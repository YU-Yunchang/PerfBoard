from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from perfboard.extractors import ClosedLoopActivationState, extract_closed_loop_activation
from perfboard.storage import (
    connect,
    init_db,
    insert_scalar_samples,
    refresh_run_stats,
    suppress_short_closed_loop_active_segments,
)


def backfill_closed_loop_active(
    db_path: str | Path,
    apply: bool = False,
) -> list[dict[str, int | str]]:
    conn = connect(db_path)
    init_db(conn)
    results: list[dict[str, int | str]] = []
    try:
        runs = conn.execute(
            "select id, name from runs where run_type = 'closed_loop' order by id"
        ).fetchall()
        for run in runs:
            record_paths = [
                Path(row["path"])
                for row in conn.execute(
                    "select path from record_files where run_id = ? order by path",
                    (run["id"],),
                )
            ]
            missing = [path for path in record_paths if not path.is_file()]
            if not record_paths or missing:
                results.append(
                    {
                        "run_id": int(run["id"]),
                        "name": str(run["name"]),
                        "status": "skipped",
                        "sample_count": 0,
                        "missing_files": len(missing),
                    }
                )
                continue

            state = ClosedLoopActivationState()
            samples = []
            for record_path in record_paths:
                samples.extend(extract_closed_loop_activation(record_path, state))

            if apply:
                with conn:
                    conn.execute(
                        """
                        delete from scalar_samples
                        where run_id = ?
                          and signal_key in ('control_noa_enable', 'closed_loop_active')
                        """,
                        (run["id"],),
                    )
                    insert_scalar_samples(conn, int(run["id"]), samples)
                    filtered = suppress_short_closed_loop_active_segments(
                        conn,
                        int(run["id"]),
                    )
                    refresh_run_stats(conn, int(run["id"]))
            else:
                filtered = {
                    "suppressed_segments": 0,
                    "suppressed_samples": 0,
                }

            results.append(
                {
                    "run_id": int(run["id"]),
                    "name": str(run["name"]),
                    "status": "updated" if apply else "ready",
                    "sample_count": len(samples),
                    "missing_files": 0,
                    **filtered,
                }
            )
    finally:
        conn.close()

    if apply and any(item["status"] == "updated" for item in results):
        vacuum = sqlite3.connect(Path(db_path))
        try:
            vacuum.execute("vacuum")
        finally:
            vacuum.close()
    return results


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Backfill real closed-loop activation without rewriting existing metrics."
    )
    parser.add_argument("--db", default="data/perfboard.sqlite3")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    results = backfill_closed_loop_active(args.db, apply=args.apply)
    for item in results:
        print(
            f"{item['run_id']}: {item['name']}: {item['status']} "
            f"({item['sample_count']} activation samples, "
            f"{item['suppressed_segments']} short segments / "
            f"{item['suppressed_samples']} samples suppressed, "
            f"{item['missing_files']} missing files)"
        )
    if not args.apply:
        print("Dry run only. Re-run with --apply to update the database.")


if __name__ == "__main__":
    main()
