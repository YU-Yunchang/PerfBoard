from __future__ import annotations

import sqlite3
from collections import defaultdict
from dataclasses import dataclass
from math import ceil
from pathlib import Path
from typing import Any


DEFAULT_DB_PATH = Path("data/perfboard.sqlite3")
RUN_TYPES = {"shadow", "closed_loop", "data_collection"}
MIN_CLOSED_LOOP_ACTIVE_DURATION_NS = 5_000_000_000
MAX_CLOSED_LOOP_ACTIVE_GAP_NS = 200_000_000


@dataclass(frozen=True)
class RunRecord:
    id: int
    name: str
    version_tag: str
    run_type: str
    data_path: str
    status: str
    record_count: int
    start_time: str | None
    end_time: str | None
    max_rmse: float | None
    max_mae: float | None


def connect(db_path: str | Path = DEFAULT_DB_PATH) -> sqlite3.Connection:
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("pragma foreign_keys = on")
    return conn


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        create table if not exists runs (
            id integer primary key autoincrement,
            name text not null,
            version_tag text not null,
            data_path text not null,
            status text not null default 'new',
            created_at text not null default current_timestamp
        );

        create table if not exists record_files (
            id integer primary key autoincrement,
            run_id integer not null references runs(id) on delete cascade,
            path text not null,
            size_bytes integer not null
        );

        create table if not exists scalar_samples (
            id integer primary key autoincrement,
            run_id integer not null references runs(id) on delete cascade,
            signal_key text not null,
            timestamp_ns integer not null,
            timestamp_label text not null,
            value real not null
        );

        create table if not exists trajectory_points (
            id integer primary key autoincrement,
            run_id integer not null references runs(id) on delete cascade,
            timestamp_ns integer not null,
            timestamp_label text not null,
            lon real not null,
            lat real not null,
            height real
        );

        create index if not exists idx_scalar_run_signal_time
            on scalar_samples(run_id, signal_key, timestamp_ns);

        create index if not exists idx_trajectory_run_time
            on trajectory_points(run_id, timestamp_ns);

        create table if not exists run_stats (
            run_id integer primary key references runs(id) on delete cascade,
            record_count integer not null default 0,
            scalar_sample_count integer not null default 0,
            trajectory_point_count integer not null default 0,
            start_time text,
            end_time text,
            max_rmse real,
            max_mae real,
            updated_at text not null default current_timestamp
        );

        create table if not exists run_signal_stats (
            run_id integer not null references runs(id) on delete cascade,
            signal_key text not null,
            sample_count integer not null,
            min_value real,
            max_value real,
            primary key (run_id, signal_key)
        );
        """
    )
    columns = {row["name"] for row in conn.execute("pragma table_info(runs)")}
    if "run_type" not in columns:
        conn.execute("alter table runs add column run_type text not null default 'shadow'")
    missing_stats = conn.execute(
        """
        select r.id
        from runs r
        left join run_stats rs on rs.run_id = r.id
        where rs.run_id is null
        """
    ).fetchall()
    for row in missing_stats:
        refresh_run_stats(conn, int(row["id"]))
    conn.commit()


def validate_run_type(run_type: str) -> str:
    if run_type not in RUN_TYPES:
        raise ValueError(f"invalid run type: {run_type}")
    return run_type


def create_run(conn: sqlite3.Connection, name: str, version_tag: str, run_type: str, data_path: str) -> int:
    validate_run_type(run_type)
    cur = conn.execute(
        "insert into runs(name, version_tag, run_type, data_path, status) values (?, ?, ?, ?, 'importing')",
        (name, version_tag, run_type, data_path),
    )
    conn.commit()
    return int(cur.lastrowid)


def set_run_status(conn: sqlite3.Connection, run_id: int, status: str) -> None:
    conn.execute("update runs set status = ? where id = ?", (status, run_id))
    conn.commit()


def update_run_metadata(
    conn: sqlite3.Connection,
    run_id: int,
    name: str,
    version_tag: str,
) -> None:
    cur = conn.execute(
        "update runs set name = ?, version_tag = ? where id = ?",
        (name, version_tag, run_id),
    )
    conn.commit()
    if cur.rowcount == 0:
        raise ValueError(f"run not found: {run_id}")


def delete_run(conn: sqlite3.Connection, run_id: int) -> None:
    cur = conn.execute("delete from runs where id = ?", (run_id,))
    if cur.rowcount == 0:
        conn.rollback()
        raise ValueError(f"run not found: {run_id}")
    conn.commit()
    conn.execute("vacuum")


def insert_record_file(conn: sqlite3.Connection, run_id: int, path: str, size_bytes: int) -> None:
    conn.execute(
        "insert into record_files(run_id, path, size_bytes) values (?, ?, ?)",
        (run_id, path, size_bytes),
    )


def insert_scalar_samples(conn: sqlite3.Connection, run_id: int, samples: list[Any]) -> None:
    conn.executemany(
        """
        insert into scalar_samples(run_id, signal_key, timestamp_ns, timestamp_label, value)
        values (?, ?, ?, ?, ?)
        """,
        [(run_id, item.signal_key, item.timestamp_ns, item.timestamp_label, item.value) for item in samples],
    )


def insert_trajectory_points(conn: sqlite3.Connection, run_id: int, points: list[Any]) -> None:
    conn.executemany(
        """
        insert into trajectory_points(run_id, timestamp_ns, timestamp_label, lon, lat, height)
        values (?, ?, ?, ?, ?, ?)
        """,
        [(run_id, item.timestamp_ns, item.timestamp_label, item.lon, item.lat, item.height) for item in points],
    )


def suppress_short_closed_loop_active_segments(
    conn: sqlite3.Connection,
    run_id: int,
    min_duration_ns: int = MIN_CLOSED_LOOP_ACTIVE_DURATION_NS,
    max_gap_ns: int = MAX_CLOSED_LOOP_ACTIVE_GAP_NS,
) -> dict[str, int]:
    rows = conn.execute(
        """
        select id, timestamp_ns, value
        from scalar_samples
        where run_id = ? and signal_key = 'closed_loop_active'
        order by timestamp_ns, id
        """,
        (run_id,),
    ).fetchall()
    suppressed_ids: list[int] = []
    active_ids: list[int] = []
    segment_start_ns: int | None = None
    last_active_ns: int | None = None
    suppressed_segments = 0

    def finish_segment() -> None:
        nonlocal active_ids, segment_start_ns, last_active_ns, suppressed_segments
        if (
            active_ids
            and segment_start_ns is not None
            and last_active_ns is not None
            and last_active_ns - segment_start_ns < min_duration_ns
        ):
            suppressed_ids.extend(active_ids)
            suppressed_segments += 1
        active_ids = []
        segment_start_ns = None
        last_active_ns = None

    for row in rows:
        timestamp_ns = int(row["timestamp_ns"])
        active = float(row["value"]) > 0.5
        if not active:
            finish_segment()
            continue
        if last_active_ns is not None and timestamp_ns - last_active_ns > max_gap_ns:
            finish_segment()
        if segment_start_ns is None:
            segment_start_ns = timestamp_ns
        active_ids.append(int(row["id"]))
        last_active_ns = timestamp_ns
    finish_segment()

    conn.executemany(
        "update scalar_samples set value = 0.0 where id = ?",
        [(sample_id,) for sample_id in suppressed_ids],
    )
    return {
        "suppressed_segments": suppressed_segments,
        "suppressed_samples": len(suppressed_ids),
    }


def refresh_run_stats(conn: sqlite3.Connection, run_id: int) -> None:
    record_count = conn.execute(
        "select count(*) from record_files where run_id = ?",
        (run_id,),
    ).fetchone()[0]
    scalar = conn.execute(
        """
        select
            count(*) as sample_count,
            min(timestamp_label) as start_time,
            max(timestamp_label) as end_time,
            max(case when signal_key = 'rollout_rmse' then value end) as max_rmse,
            max(case when signal_key = 'rollout_mae' then value end) as max_mae
        from scalar_samples
        where run_id = ?
        """,
        (run_id,),
    ).fetchone()
    trajectory = conn.execute(
        """
        select
            count(*) as point_count,
            min(timestamp_label) as start_time,
            max(timestamp_label) as end_time
        from trajectory_points
        where run_id = ?
        """,
        (run_id,),
    ).fetchone()
    start_candidates = [item for item in (scalar["start_time"], trajectory["start_time"]) if item]
    end_candidates = [item for item in (scalar["end_time"], trajectory["end_time"]) if item]
    conn.execute(
        """
        insert into run_stats(
            run_id, record_count, scalar_sample_count, trajectory_point_count,
            start_time, end_time, max_rmse, max_mae, updated_at
        )
        values (?, ?, ?, ?, ?, ?, ?, ?, current_timestamp)
        on conflict(run_id) do update set
            record_count = excluded.record_count,
            scalar_sample_count = excluded.scalar_sample_count,
            trajectory_point_count = excluded.trajectory_point_count,
            start_time = excluded.start_time,
            end_time = excluded.end_time,
            max_rmse = excluded.max_rmse,
            max_mae = excluded.max_mae,
            updated_at = current_timestamp
        """,
        (
            run_id,
            record_count,
            scalar["sample_count"],
            trajectory["point_count"],
            min(start_candidates) if start_candidates else None,
            max(end_candidates) if end_candidates else None,
            scalar["max_rmse"],
            scalar["max_mae"],
        ),
    )
    conn.execute("delete from run_signal_stats where run_id = ?", (run_id,))
    conn.execute(
        """
        insert into run_signal_stats(run_id, signal_key, sample_count, min_value, max_value)
        select run_id, signal_key, count(*), min(value), max(value)
        from scalar_samples
        where run_id = ?
        group by run_id, signal_key
        """,
        (run_id,),
    )


def refresh_all_stats(conn: sqlite3.Connection) -> None:
    for row in conn.execute("select id from runs order by id"):
        refresh_run_stats(conn, int(row["id"]))
    conn.commit()


def list_runs(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        select
            r.id,
            r.name,
            r.version_tag,
            r.run_type,
            r.data_path,
            r.status,
            coalesce(rs.record_count, 0) as record_count,
            rs.start_time,
            rs.end_time,
            rs.max_rmse,
            rs.max_mae
        from runs r
        left join run_stats rs on rs.run_id = r.id
        order by r.id desc
        """
    ).fetchall()
    return [dict(row) for row in rows]


def get_series(conn: sqlite3.Connection, run_id: int, signal_key: str) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        select timestamp_ns, timestamp_label, value
        from scalar_samples
        where run_id = ? and signal_key = ?
        order by timestamp_ns
        """,
        (run_id, signal_key),
    ).fetchall()
    return [dict(row) for row in rows]


def get_signals(conn: sqlite3.Connection, run_id: int) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        select
            signal_key,
            sample_count,
            min_value,
            max_value
        from run_signal_stats
        where run_id = ?
        order by
            case signal_key
                when 'rollout_rmse' then 0
                when 'rollout_mae' then 1
                when 'policy_rollout_station_rmse' then 2
                when 'policy_rollout_station_mae' then 3
                when 'sim_rollout_position_ade' then 4
                when 'sim_rollout_position_fde' then 5
                when 'sim_rollout_position_ade_y' then 6
                when 'sim_rollout_position_ade_x' then 7
                when 'closed_loop_lateral_error' then 10
                when 'closed_loop_actual_speed' then 11
                when 'closed_loop_reference_speed' then 12
                when 'closed_loop_speed_tracking_error' then 13
                when 'closed_loop_station_error' then 14
                when 'closed_loop_target_angle' then 15
                when 'actual_steering_angle' then 16
                when 'closed_loop_target_acceleration' then 17
                when 'closed_loop_target_torque' then 18
                when 'closed_loop_path_curvature' then 19
                when 'closed_loop_reference_acceleration' then 20
                when 'localization_longitudinal_acceleration' then 30
                when 'vehicle_yaw_rate' then 31
                when 'closed_loop_active' then 97
                when 'vehicle_speed' then 98
                else 99
            end,
            signal_key
        """,
        (run_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def get_trajectory(conn: sqlite3.Connection, run_id: int, limit: int = 5000) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        select timestamp_ns, timestamp_label, lon, lat, height
        from trajectory_points
        where run_id = ?
        order by timestamp_ns
        """,
        (run_id,),
    ).fetchall()
    points = [dict(row) for row in rows]
    if len(points) <= limit:
        return points
    step = max(1, len(points) // limit)
    return points[::step]


def get_run_time_domain(conn: sqlite3.Connection, run_id: int) -> dict[str, int | None]:
    row = conn.execute(
        """
        select
            min(timestamp_ns) as start_ns,
            max(timestamp_ns) as end_ns
        from (
            select min(timestamp_ns) as timestamp_ns from scalar_samples where run_id = ?
            union all
            select max(timestamp_ns) as timestamp_ns from scalar_samples where run_id = ?
            union all
            select min(timestamp_ns) as timestamp_ns from trajectory_points where run_id = ?
            union all
            select max(timestamp_ns) as timestamp_ns from trajectory_points where run_id = ?
        )
        """,
        (run_id, run_id, run_id, run_id),
    ).fetchone()
    return {"start_ns": row["start_ns"], "end_ns": row["end_ns"]}


def get_series_batch(
    conn: sqlite3.Connection,
    run_id: int,
    signal_keys: list[str],
    start_ns: int | None = None,
    end_ns: int | None = None,
    max_points: int = 2000,
) -> dict[str, list[dict[str, Any]]]:
    keys = list(dict.fromkeys(signal_keys))
    result: dict[str, list[dict[str, Any]]] = {key: [] for key in keys}
    if not keys:
        return result
    placeholders = ",".join("?" for _ in keys)
    clauses = ["run_id = ?", f"signal_key in ({placeholders})"]
    params: list[Any] = [run_id, *keys]
    if start_ns is not None:
        clauses.append("timestamp_ns >= ?")
        params.append(start_ns)
    if end_ns is not None:
        clauses.append("timestamp_ns <= ?")
        params.append(end_ns)
    rows = conn.execute(
        f"""
        select signal_key, timestamp_ns, timestamp_label, value
        from scalar_samples
        where {' and '.join(clauses)}
        order by signal_key, timestamp_ns
        """,
        params,
    ).fetchall()
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[row["signal_key"]].append(
            {
                "timestamp_ns": row["timestamp_ns"],
                "timestamp_label": row["timestamp_label"],
                "value": row["value"],
            }
        )
    for key in keys:
        result[key] = downsample_peak_preserving(grouped.get(key, []), max_points)
    return result


def downsample_peak_preserving(
    points: list[dict[str, Any]],
    max_points: int,
) -> list[dict[str, Any]]:
    if max_points <= 0 or len(points) <= max_points:
        return points
    bucket_count = max(1, max_points // 4)
    bucket_size = ceil(len(points) / bucket_count)
    selected: list[tuple[int, dict[str, Any]]] = []
    for start in range(0, len(points), bucket_size):
        bucket = points[start : start + bucket_size]
        candidates = {
            start: bucket[0],
            start + len(bucket) - 1: bucket[-1],
        }
        min_offset, min_point = min(enumerate(bucket), key=lambda item: float(item[1]["value"]))
        max_offset, max_point = max(enumerate(bucket), key=lambda item: float(item[1]["value"]))
        candidates[start + min_offset] = min_point
        candidates[start + max_offset] = max_point
        selected.extend(sorted(candidates.items()))
    selected.sort(key=lambda item: item[0])
    return [point for _, point in selected[:max_points]]


def get_histogram_values(
    conn: sqlite3.Connection,
    run_id: int,
    signal_key: str,
) -> tuple[str, list[float]]:
    run = conn.execute("select run_type from runs where id = ?", (run_id,)).fetchone()
    if run is None:
        raise ValueError(f"run not found: {run_id}")
    metric_rows = conn.execute(
        """
        select timestamp_ns, value
        from scalar_samples
        where run_id = ? and signal_key = ?
        order by timestamp_ns
        """,
        (run_id, signal_key),
    ).fetchall()
    run_type = run["run_type"]
    if run_type == "data_collection":
        return "none", [float(row["value"]) for row in metric_rows]
    validity_key = "vehicle_speed" if run_type == "shadow" else "closed_loop_active"
    validity_rows = conn.execute(
        """
        select timestamp_ns, value
        from scalar_samples
        where run_id = ? and signal_key = ?
        order by timestamp_ns
        """,
        (run_id, validity_key),
    ).fetchall()
    if not metric_rows or not validity_rows:
        return "moving" if run_type == "shadow" else "closed_loop_active", []
    if run_type == "shadow":
        return "moving", _nearest_filtered_values(metric_rows, validity_rows, 0.05)
    return "closed_loop_active", _active_values(metric_rows, validity_rows)


def _nearest_filtered_values(
    metric_rows: list[sqlite3.Row],
    validity_rows: list[sqlite3.Row],
    threshold: float,
) -> list[float]:
    values = []
    validity_index = 0
    for point in metric_rows:
        while (
            validity_index < len(validity_rows) - 1
            and abs(validity_rows[validity_index + 1]["timestamp_ns"] - point["timestamp_ns"])
            <= abs(validity_rows[validity_index]["timestamp_ns"] - point["timestamp_ns"])
        ):
            validity_index += 1
        if float(validity_rows[validity_index]["value"]) > threshold:
            values.append(float(point["value"]))
    return values


def _active_values(
    metric_rows: list[sqlite3.Row],
    enable_rows: list[sqlite3.Row],
) -> list[float]:
    values = []
    enable_index = 0
    max_age_ns = 200_000_000
    for point in metric_rows:
        while (
            enable_index < len(enable_rows) - 1
            and enable_rows[enable_index + 1]["timestamp_ns"] <= point["timestamp_ns"]
        ):
            enable_index += 1
        enable = enable_rows[enable_index]
        age = point["timestamp_ns"] - enable["timestamp_ns"]
        if float(enable["value"]) > 0.5 and 0 <= age <= max_age_ns:
            values.append(float(point["value"]))
    return values


def build_histogram(
    values: list[float],
    bin_count: int = 40,
    requested_xmax: float | None = None,
) -> dict[str, Any]:
    if not values:
        return {
            "data_min": None,
            "data_max": None,
            "default_xmax": None,
            "x_min": None,
            "x_max": None,
            "symmetric": False,
            "sample_count": 0,
            "bins": [],
        }
    data_min = min(values)
    data_max = max(values)
    symmetric = data_min < 0
    default_xmax = max(abs(data_min), abs(data_max)) if symmetric else data_max
    x_max = requested_xmax if requested_xmax is not None and requested_xmax > 0 else default_xmax
    if not symmetric and x_max <= min(0.0, data_min):
        x_max = max(default_xmax, min(0.0, data_min) + 1e-12)
    x_min = -x_max if symmetric else min(0.0, data_min)
    visible = [value for value in values if x_min <= value <= x_max]
    count = max(8, min(200, bin_count))
    width = max(1e-12, x_max - x_min)
    bins = [
        {
            "x0": x_min + width * index / count,
            "x1": x_min + width * (index + 1) / count,
            "count": 0,
            "frequency": 0.0,
        }
        for index in range(count)
    ]
    for value in visible:
        index = min(count - 1, max(0, int((value - x_min) / width * count)))
        bins[index]["count"] += 1
    if visible:
        for item in bins:
            item["frequency"] = item["count"] / len(visible)
    return {
        "data_min": data_min,
        "data_max": data_max,
        "default_xmax": default_xmax,
        "x_min": x_min,
        "x_max": x_max,
        "symmetric": symmetric,
        "sample_count": len(visible),
        "bins": bins,
    }
