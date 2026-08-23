from __future__ import annotations

import argparse
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from perfboard.extractors import extract_closed_loop_lateral_error
from perfboard.storage import connect, init_db, insert_scalar_samples, refresh_run_stats


def backfill_closed_loop_lateral_error(
    db_path: str | Path,
    run_id: int | None = None,
    apply: bool = False,
) -> list[dict[str, int | str]]:
    conn = connect(db_path)
    init_db(conn)
    results: list[dict[str, int | str]] = []
    try:
        query = "select id, name from runs where run_type = 'closed_loop'"
        params: tuple[int, ...] = ()
        if run_id is not None:
            query += " and id = ?"
            params = (run_id,)
        runs = conn.execute(f"{query} order by id", params).fetchall()
        for run in runs:
            existing_count = int(
                conn.execute(
                    """
                    select count(*) from scalar_samples
                    where run_id = ? and signal_key = 'closed_loop_lateral_error'
                    """,
                    (run["id"],),
                ).fetchone()[0]
            )
            if existing_count:
                results.append(
                    {
                        "run_id": int(run["id"]),
                        "name": str(run["name"]),
                        "status": "skipped_existing",
                        "sample_count": existing_count,
                        "missing_files": 0,
                    }
                )
                continue

            record_paths = [
                Path(row["path"])
                for row in conn.execute(
                    "select path from record_files where run_id = ? order by path",
                    (run["id"],),
                )
            ]
            missing_files = [path for path in record_paths if not path.is_file()]
            if not record_paths or missing_files:
                results.append(
                    {
                        "run_id": int(run["id"]),
                        "name": str(run["name"]),
                        "status": "skipped_missing_files",
                        "sample_count": 0,
                        "missing_files": len(missing_files),
                    }
                )
                continue

            samples = []
            for record_path in record_paths:
                samples.extend(extract_closed_loop_lateral_error(record_path))
            if apply:
                with conn:
                    insert_scalar_samples(conn, int(run["id"]), samples)
                    refresh_run_stats(conn, int(run["id"]))
            results.append(
                {
                    "run_id": int(run["id"]),
                    "name": str(run["name"]),
                    "status": "updated" if apply else "ready",
                    "sample_count": len(samples),
                    "missing_files": 0,
                }
            )
    finally:
        conn.close()
    return results


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Backfill missing closed-loop lateral-error samples without rewriting other metrics."
    )
    parser.add_argument("--db", default="data/perfboard.sqlite3")
    parser.add_argument("--run-id", type=int)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    for item in backfill_closed_loop_lateral_error(args.db, args.run_id, args.apply):
        print(
            f"{item['run_id']}: {item['name']}: {item['status']} "
            f"({item['sample_count']} lateral-error samples, {item['missing_files']} missing files)"
        )
    if not args.apply:
        print("Dry run only. Re-run with --apply to update the database.")


if __name__ == "__main__":
    main()
