from __future__ import annotations

import argparse
import json
import mimetypes
import sys
import threading
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .ingest import import_run
from .storage import (
    build_histogram,
    connect,
    delete_run,
    get_histogram_values,
    get_run_time_domain,
    get_series,
    get_series_batch,
    get_signals,
    get_trajectory,
    init_db,
    list_runs,
    update_run_metadata,
)


ROOT = Path(__file__).resolve().parent
STATIC_DIR = ROOT / "static"
DB_PATH = Path("data/perfboard.sqlite3")
RESPONSE_CACHE_SIZE = 32
RESPONSE_CACHE: OrderedDict[tuple, object] = OrderedDict()
RESPONSE_CACHE_LOCK = threading.Lock()


class PerfBoardHandler(BaseHTTPRequestHandler):
    server_version = "PerfBoard/0.1"

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/api/runs":
            self._json(self._with_db(list_runs))
            return
        if path == "/api/directories":
            query = parse_qs(parsed.query)
            requested_path = query.get("path", [""])[0]
            try:
                self._json(list_directories(requested_path))
            except Exception as exc:
                self._error(400, str(exc))
            return
        if path.startswith("/api/runs/") and path.endswith("/trajectory"):
            run_id = _extract_run_id(path)
            if run_id is None:
                self._error(404, "run not found")
                return
            self._json(self._with_db(lambda conn: get_trajectory(conn, run_id)))
            return
        if path.startswith("/api/runs/") and path.endswith("/signals"):
            run_id = _extract_run_id(path)
            if run_id is None:
                self._error(404, "run not found")
                return
            self._json(self._with_db(lambda conn: get_signals(conn, run_id)))
            return
        if path.startswith("/api/runs/") and path.endswith("/series"):
            run_id = _extract_run_id(path)
            query = parse_qs(parsed.query)
            signal = query.get("signal", ["rollout_rmse"])[0]
            if run_id is None:
                self._error(404, "run not found")
                return
            self._json(self._with_db(lambda conn: get_series(conn, run_id, signal)))
            return
        if path.startswith("/api/runs/") and path.endswith("/detail"):
            run_id = _extract_run_id(path)
            if run_id is None:
                self._error(404, "run not found")
                return
            query = parse_qs(parsed.query)
            signal_keys = [
                item.strip()
                for value in query.get("signals", [])
                for item in value.split(",")
                if item.strip()
            ]
            start_ns = _optional_int(query.get("start_ns", [None])[0])
            end_ns = _optional_int(query.get("end_ns", [None])[0])
            requested_max_points = _optional_int(query.get("max_points", ["2000"])[0])
            max_points = (
                0
                if requested_max_points == 0
                else max(100, min(10_000, requested_max_points or 2000))
            )
            include_trajectory = query.get("trajectory", ["1"])[0] != "0"
            cache_key = (
                "detail",
                run_id,
                tuple(signal_keys),
                start_ns,
                end_ns,
                max_points,
                include_trajectory,
            )
            self._json(
                cached_response(
                    cache_key,
                    lambda: self._with_db(
                        lambda conn: {
                            "domain": get_run_time_domain(conn, run_id),
                            "signals": get_signals(conn, run_id),
                            "series": get_series_batch(
                                conn,
                                run_id,
                                signal_keys,
                                start_ns,
                                end_ns,
                                max_points,
                            ),
                            "trajectory": get_trajectory(conn, run_id) if include_trajectory else None,
                        }
                    ),
                )
            )
            return
        if path.startswith("/api/runs/") and path.endswith("/histogram-values"):
            run_id = _extract_run_id(path)
            if run_id is None:
                self._error(404, "run not found")
                return
            query = parse_qs(parsed.query)
            signal = query.get("signal", [""])[0].strip()
            if not signal:
                self._error(400, "signal is required")
                return
            cache_key = ("histogram-values", run_id, signal)

            def histogram_values_response():
                def query_values(conn):
                    filter_mode, values = get_histogram_values(conn, run_id, signal)
                    return {
                        "signal": signal,
                        "filter_mode": filter_mode,
                        "values": values,
                    }

                return self._with_db(query_values)

            self._json(cached_response(cache_key, histogram_values_response))
            return
        if path.startswith("/api/runs/") and path.endswith("/histogram"):
            run_id = _extract_run_id(path)
            if run_id is None:
                self._error(404, "run not found")
                return
            query = parse_qs(parsed.query)
            signal = query.get("signal", [""])[0].strip()
            if not signal:
                self._error(400, "signal is required")
                return
            bins = max(8, min(200, _optional_int(query.get("bins", ["40"])[0]) or 40))
            xmax = _optional_float(query.get("xmax", [None])[0])
            cache_key = ("histogram", run_id, signal, bins, xmax)

            def histogram_response():
                def query_histogram(conn):
                    filter_mode, values = get_histogram_values(conn, run_id, signal)
                    result = build_histogram(values, bins, xmax)
                    result.update({"signal": signal, "filter_mode": filter_mode})
                    return result

                return self._with_db(query_histogram)

            self._json(cached_response(cache_key, histogram_response))
            return
        self._static(path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/runs/import":
            payload = self._read_json()
            try:
                result = import_run(
                    name=str(payload.get("name", "")).strip(),
                    version_tag=str(payload.get("version_tag", "")).strip(),
                    run_type=str(payload.get("run_type", "")).strip(),
                    data_path=str(payload.get("data_path", "")).strip(),
                    db_path=DB_PATH,
                )
            except Exception as exc:
                self._error(400, str(exc))
                return
            clear_response_cache()
            self._json(result)
            return
        if parsed.path.startswith("/api/runs/") and parsed.path.endswith("/metadata"):
            run_id = _extract_run_id(parsed.path)
            if run_id is None:
                self._error(404, "run not found")
                return
            payload = self._read_json()
            name = str(payload.get("name", "")).strip()
            version_tag = str(payload.get("version_tag", "")).strip()
            if "run_type" in payload:
                self._error(400, "run type cannot be changed after import")
                return
            if not name:
                self._error(400, "run name is required")
                return
            if not version_tag:
                self._error(400, "version tag is required")
                return
            try:
                self._with_db(lambda conn: update_run_metadata(conn, run_id, name, version_tag))
            except Exception as exc:
                self._error(400, str(exc))
                return
            clear_response_cache(run_id)
            self._json({"id": run_id, "name": name, "version_tag": version_tag})
            return
        self._error(404, "not found")

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        run_id = _extract_run_id(parsed.path)
        if run_id is None or parsed.path.rstrip("/") != f"/api/runs/{run_id}":
            self._error(404, "not found")
            return
        try:
            self._with_db(lambda conn: delete_run(conn, run_id))
        except Exception as exc:
            self._error(400, str(exc))
            return
        clear_response_cache(run_id)
        self._json({"id": run_id, "deleted": True})

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("[perfboard] " + fmt % args + "\n")

    def _with_db(self, func):
        conn = connect(DB_PATH)
        try:
            return func(conn)
        finally:
            conn.close()

    def _read_json(self) -> dict:
        length = int(self.headers.get("content-length", "0"))
        raw = self.rfile.read(length)
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def _json(self, value, status: int = 200) -> None:
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, status: int, message: str) -> None:
        self._json({"error": message}, status=status)

    def _static(self, path: str) -> None:
        if path == "/":
            path = "/index.html"
        target = (STATIC_DIR / path.lstrip("/")).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.exists():
            self._error(404, "not found")
            return
        content = target.read_bytes()
        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("content-type", content_type)
        self.send_header("content-length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


def _extract_run_id(path: str) -> int | None:
    parts = [part for part in path.split("/") if part]
    if len(parts) < 3 or parts[0] != "api" or parts[1] != "runs":
        return None
    try:
        return int(parts[2])
    except ValueError:
        return None


def _optional_int(value: str | None) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _optional_float(value: str | None) -> float | None:
    if value is None or value == "":
        return None
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if result > 0 else None


def cached_response(key: tuple, factory):
    with RESPONSE_CACHE_LOCK:
        if key in RESPONSE_CACHE:
            value = RESPONSE_CACHE.pop(key)
            RESPONSE_CACHE[key] = value
            return value
    value = factory()
    with RESPONSE_CACHE_LOCK:
        RESPONSE_CACHE[key] = value
        while len(RESPONSE_CACHE) > RESPONSE_CACHE_SIZE:
            RESPONSE_CACHE.popitem(last=False)
    return value


def clear_response_cache(run_id: int | None = None) -> None:
    with RESPONSE_CACHE_LOCK:
        if run_id is None:
            RESPONSE_CACHE.clear()
            return
        for key in list(RESPONSE_CACHE):
            if len(key) > 1 and key[1] == run_id:
                RESPONSE_CACHE.pop(key, None)


def list_directories(path_value: str) -> dict:
    requested = Path(path_value).expanduser() if path_value else default_directory_path()
    path = requested.resolve()
    if not path.exists():
        raise ValueError(f"directory does not exist: {path}")
    if not path.is_dir():
        path = path.parent.resolve()

    entries = []
    for child in path.iterdir():
        try:
            if child.is_dir():
                entries.append({"name": child.name, "path": str(child.resolve())})
        except OSError:
            continue
    entries.sort(key=lambda item: item["name"].lower())
    parent = path.parent if path.parent != path else None
    shortcuts = [
        {"label": "Home", "path": str(Path.home())},
        {"label": "Documents", "path": str(Path.home() / "Documents")},
        {"label": "Workspace", "path": str(Path.cwd())},
    ]
    return {
        "path": str(path),
        "parent": str(parent) if parent else None,
        "entries": entries,
        "shortcuts": [item for item in shortcuts if Path(item["path"]).exists()],
    }


def default_directory_path() -> Path:
    documents = Path.home() / "Documents"
    return documents if documents.exists() else Path.home()


def main(host: str = "127.0.0.1", port: int = 8765) -> None:
    global DB_PATH
    conn = connect(DB_PATH)
    init_db(conn)
    conn.close()
    server = ThreadingHTTPServer((host, port), PerfBoardHandler)
    url = f"http://{host}:{port}"
    print(f"PerfBoard running at {url}", flush=True)
    server.serve_forever()


def cli_main() -> None:
    global DB_PATH
    parser = argparse.ArgumentParser(description="Run the PerfBoard local web server.")
    parser.add_argument("--host", default="127.0.0.1", help="Host to bind. Default: 127.0.0.1")
    parser.add_argument("--port", default=8765, type=int, help="Port to bind. Default: 8765")
    parser.add_argument("--db", default=str(DB_PATH), help="SQLite database path. Default: data/perfboard.sqlite3")
    args = parser.parse_args()

    DB_PATH = Path(args.db)
    main(host=args.host, port=args.port)
