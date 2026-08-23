# PerfBoard MVP Design

## Goal

Build a local visualization tool for neural-network driving controller
performance data. The product is TensorBoard-like in spirit, but the primary
unit is a road-test `run`, not a model training step or a single record file.

## Core Entities

- `version_tag`: A user-created label for the model version used on vehicle.
- `run`: A 5-20 minute driving session. A run has a name, a version tag, and a
  local directory containing record slices.
- `record_file`: A one-minute `.record` slice copied from vehicle storage.
- `signal`: A time-series or trajectory extracted from records.
- `metric`: A scalar summary derived from one or more signals.

## MVP Workflow

1. User opens PerfBoard locally.
2. User registers a run by entering:
   - run name
   - model version tag
   - local directory path
3. PerfBoard scans `.record` files recursively under that directory.
4. PerfBoard extracts the first supported signals:
   - rollout MAE from `total_path_length`
   - rollout RMSE from `total_path_time`
   - ego lon/lat/height from `position_llh`
5. PerfBoard stores extracted data in SQLite.
6. User views:
   - detail page for one run
   - overview table for all runs
   - comparison page for 2-4 runs

## Distribution Direction

Development may use Python, Node, and packaging tools. End-user distribution
should not require users to install Python, Node, Apollo, or Cyber tooling.

The planned path is:

1. Build the functional prototype as a Python local server plus static web UI.
2. Add a desktop wrapper or Python app bundle that includes runtime assets.
3. Package per platform, starting with macOS.

## Parser Strategy

The MVP includes a lightweight Cyber record reader. It reads section headers,
channel metadata, and chunk bodies directly from `.record` files. It does not
require Apollo or `cyber_record`.

Current assumptions validated on the sample run:

- File header section starts at offset `0`.
- The main section stream starts after a 2048-byte reserved header payload.
- Section header format is little-endian `uint64 section_type` and
  `uint64 payload_size`.
- Channel sections have type `4`.
- Chunk body sections have type `2`.
- Chunk body payload contains repeated `SingleMessage` entries.
- `SingleMessage` contains channel name, timestamp, and serialized payload.

The first parser version hardcodes field numbers for the first signals. The
future general parser should use embedded protobuf descriptors to resolve
configurable field paths.

## UI Modes

### Detail

Select one run and inspect:

- route/trajectory plot
- rollout RMSE time series
- rollout MAE time series
- summary metric cards

### Overview

Tabular view across runs:

- run name
- version tag
- start/end time
- record count
- max RMSE
- max MAE

### Compare

Select 2-4 runs and overlay:

- rollout RMSE
- rollout MAE

Trajectory comparison will follow after the first plot workflow is stable.
