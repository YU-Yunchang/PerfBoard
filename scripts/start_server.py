from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
LOG_PATH = Path("/private/tmp/perfboard.log")
PID_PATH = Path("/private/tmp/perfboard.pid")


def main() -> int:
    parser = argparse.ArgumentParser(description="Start PerfBoard as a detached local server.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=8765, type=int)
    args = parser.parse_args()

    log = LOG_PATH.open("ab")
    env = os.environ.copy()
    env["NO_PROXY"] = "127.0.0.1,localhost"
    env["no_proxy"] = "127.0.0.1,localhost"

    process = subprocess.Popen(
        [
            sys.executable,
            "-B",
            str(ROOT / "run_perfboard.py"),
            "--host",
            args.host,
            "--port",
            str(args.port),
        ],
        cwd=str(ROOT),
        stdout=log,
        stderr=log,
        env=env,
        start_new_session=True,
    )
    PID_PATH.write_text(str(process.pid), encoding="utf-8")

    url = f"http://{args.host}:{args.port}/api/runs"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(20):
        time.sleep(0.25)
        if process.poll() is not None:
            print(f"PerfBoard exited early with code {process.returncode}. See {LOG_PATH}")
            return 1
        try:
            with opener.open(url, timeout=1) as response:
                response.read(1)
            print(f"PerfBoard running at http://{args.host}:{args.port}")
            print(f"pid={process.pid}")
            print(f"log={LOG_PATH}")
            return 0
        except (OSError, urllib.error.URLError):
            continue

    print(f"PerfBoard did not respond at http://{args.host}:{args.port}. See {LOG_PATH}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
