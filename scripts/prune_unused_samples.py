from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from perfboard.metric_catalog import signal_allowlist
from perfboard.storage import connect, init_db, refresh_all_stats


def prune_database(db_path: str | Path, apply: bool = False) -> list[dict[str, int | str]]:
    conn = connect(db_path)
    init_db(conn)
    results = []
    try:
        for run in conn.execute("select id, name, run_type from runs order by id"):
            allowed = sorted(signal_allowlist(run["run_type"]))
            placeholders = ",".join("?" for _ in allowed)
            removable = conn.execute(
                f"""
                select count(*)
                from scalar_samples
                where run_id = ? and signal_key not in ({placeholders})
                """,
                (run["id"], *allowed),
            ).fetchone()[0]
            results.append(
                {
                    "run_id": int(run["id"]),
                    "name": str(run["name"]),
                    "run_type": str(run["run_type"]),
                    "removable_samples": int(removable),
                }
            )
            if apply and removable:
                conn.execute(
                    f"""
                    delete from scalar_samples
                    where run_id = ? and signal_key not in ({placeholders})
                    """,
                    (run["id"], *allowed),
                )
        if apply:
            refresh_all_stats(conn)
            integrity = conn.execute("pragma integrity_check").fetchone()[0]
            if integrity != "ok":
                raise RuntimeError(f"SQLite integrity check failed: {integrity}")
    finally:
        conn.close()
    if apply:
        vacuum = sqlite3.connect(Path(db_path))
        try:
            vacuum.execute("vacuum")
        finally:
            vacuum.close()
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Remove samples outside each run type's visualization whitelist.")
    parser.add_argument("--db", default="data/perfboard.sqlite3")
    parser.add_argument("--apply", action="store_true", help="Delete samples and compact the database.")
    args = parser.parse_args()
    results = prune_database(args.db, apply=args.apply)
    for item in results:
        print(
            f"{item['run_id']}: {item['name']} ({item['run_type']}): "
            f"{item['removable_samples']} removable samples"
        )
    if not args.apply:
        print("Dry run only. Re-run with --apply to delete and VACUUM.")


if __name__ == "__main__":
    main()
