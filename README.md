# PerfBoard

PerfBoard is a local-first performance board for autonomous driving control
experiments. The first MVP focuses on Apollo/Cyber-style `.record` files from
road-test runs:

- Register a run by name, model version tag, and local record directory.
- Extract rollout metrics from `/hirain/control/policy_imagined_rollout_traj`.
- Extract ego trajectory from `/hirain/localization/global_pose`.
- Review runs, overview metrics, run detail plots, and 2-4 run comparisons.

The current prototype intentionally uses only Python standard-library modules
at runtime. This keeps the first distribution path simple and leaves room to
bundle a richer UI and parser dependencies later.

## Quick Start

PerfBoard requires Python 3.10 or newer and has no third-party runtime
dependencies.

```bash
python3 run_perfboard.py
```

Then open:

```text
http://127.0.0.1:8765
```

If a local proxy interferes with localhost requests, bypass the proxy for
`127.0.0.1` and `localhost`. For command-line checks:

```bash
curl --noproxy '*' http://127.0.0.1:8765/api/runs
```

You can also choose a different port:

```bash
python3 run_perfboard.py --port 8877
```

For a detached local server during development:

```bash
python3 -B scripts/start_server.py --port 8765
```

The import form expects a local directory containing one or more `.record`
files. It stores only metadata, extracted samples, and summary metrics in
SQLite; raw record files stay in their original location.

## Use the Shared Data Snapshot

The GitHub repository contains source code only. A versioned SQLite snapshot is
published separately on the corresponding GitHub Release so collaborators can
review the existing runs without obtaining the raw `.record` files.

1. Clone the repository or download its source archive.
2. Download `perfboard-data-v0.1.0.zip` from the `v0.1.0` Release.
3. Extract the archive in the repository root. The database should end up at
   `data/perfboard.sqlite3`.
4. Start PerfBoard:

   ```bash
   python3 run_perfboard.py
   ```

   On Windows, use `python run_perfboard.py` if the `python3` command is not
   available.

5. Open `http://127.0.0.1:8765` in a browser.

The shared snapshot contains parsed metrics and trajectories, but not the raw
record files. Original local record paths are removed from the published
snapshot. Existing dashboards and comparisons work; re-importing those runs
requires obtaining the raw records separately.

To start with an empty database instead, skip the snapshot download. PerfBoard
creates `data/perfboard.sqlite3` automatically on first launch.

## First Supported Signals

| Key | Topic | Field |
| --- | --- | --- |
| `rollout_mae` | `/hirain/control/policy_imagined_rollout_traj` | `total_path_length` |
| `rollout_rmse` | `/hirain/control/policy_imagined_rollout_traj` | `total_path_time` |
| `ego_trajectory` | `/hirain/localization/global_pose` | `position_llh.lon/lat/height` |
