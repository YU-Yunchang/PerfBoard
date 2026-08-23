from __future__ import annotations

from pathlib import Path

from .extractors import ClosedLoopActivationState, extract_record
from .record_reader import find_record_files
from .storage import (
    connect,
    create_run,
    init_db,
    insert_record_file,
    insert_scalar_samples,
    insert_trajectory_points,
    refresh_run_stats,
    set_run_status,
    suppress_short_closed_loop_active_segments,
    validate_run_type,
)


def import_run(
    name: str,
    version_tag: str,
    run_type: str,
    data_path: str,
    db_path: str | Path = "data/perfboard.sqlite3",
) -> dict:
    validate_run_type(run_type)
    root = Path(data_path).expanduser().resolve()
    if not root.exists():
        raise FileNotFoundError(f"data path does not exist: {root}")

    record_files = find_record_files(root)
    if not record_files:
        raise FileNotFoundError(f"no .record files found under: {root}")

    conn = connect(db_path)
    init_db(conn)
    run_id = create_run(conn, name, version_tag, run_type, str(root))
    total_scalars = 0
    total_points = 0
    closed_loop_state = ClosedLoopActivationState() if run_type == "closed_loop" else None
    try:
        for record_path in record_files:
            insert_record_file(conn, run_id, str(record_path), record_path.stat().st_size)
            extracted = extract_record(record_path, run_type, closed_loop_state)
            insert_scalar_samples(conn, run_id, extracted.scalar_samples)
            insert_trajectory_points(conn, run_id, extracted.trajectory_points)
            total_scalars += len(extracted.scalar_samples)
            total_points += len(extracted.trajectory_points)
            conn.commit()
        if run_type == "closed_loop":
            suppress_short_closed_loop_active_segments(conn, run_id)
        refresh_run_stats(conn, run_id)
        conn.commit()
        set_run_status(conn, run_id, "ready")
    except Exception:
        set_run_status(conn, run_id, "failed")
        raise
    finally:
        conn.close()

    return {
        "run_id": run_id,
        "record_count": len(record_files),
        "scalar_samples": total_scalars,
        "trajectory_points": total_points,
    }
