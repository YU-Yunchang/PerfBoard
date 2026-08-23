const state = {
  runs: [],
  selectedRunId: null,
  trajectoryColorSignal: null,
  trajectoryPlot: null,
  trajectoryView: defaultTrajectoryView(),
  histogramSignal: null,
  histogramData: null,
  histogramViews: {},
  compareHistogramSignal: null,
  compareHistogramData: null,
  compareHistogramViews: {},
  closedCompareHistogramData: {},
  closedCompareHistogramAnimationFrames: {},
  compareMode: "shadow",
  compareSelections: {
    shadow: ["", "", "", ""],
    closed_loop: ["", "", "", ""],
  },
  compareRenderVersion: 0,
  compareAbortController: null,
  metricTimeView: null,
  metricTimeHoverNs: null,
  activeRunType: null,
  detailRenderVersion: 0,
  directoryBrowser: {
    path: null,
    parent: null,
    shortcuts: [],
  },
  lineChartData: {},
  lineChartViews: {},
  lineChartSymmetry: {},
  lineChartRenderers: {},
  lineChartLodCache: new Map(),
  metricTimeAnimationFrame: null,
  activeView: "import",
  activeRunId: null,
  currentDetail: null,
  detailCache: new Map(),
  detailAbortController: null,
  histogramRenderVersion: 0,
  histogramAnimationFrame: null,
  compareHistogramAnimationFrame: null,
};

const colors = ["#0f766e", "#b42318", "#1d4ed8", "#b7791f"];
const signalLabels = {
  rollout_rmse: "Lateral RMSE",
  rollout_mae: "Lateral MAE",
  policy_rollout_station_rmse: "Station RMSE",
  policy_rollout_station_mae: "Station MAE",
  sim_rollout_position_ade: "Simulator ADE",
  sim_rollout_position_fde: "Simulator FDE",
  sim_rollout_position_ade_y: "Simulator ADE_Y",
  sim_rollout_position_ade_x: "Simulator ADE_X",
  vehicle_speed: "Vehicle Speed",
  closed_loop_lateral_error: "Lateral Error",
  closed_loop_actual_speed: "Actual Speed",
  closed_loop_reference_speed: "Reference Speed",
  closed_loop_speed_tracking_error: "Speed Tracking Error",
  closed_loop_station_error: "Station Error",
  closed_loop_target_angle: "Target Steering Angle",
  actual_steering_angle: "Actual Steering Angle",
  closed_loop_target_acceleration: "Target Acceleration",
  closed_loop_target_torque: "Target Wheel Torque",
  closed_loop_path_curvature: "Path Curvature",
  closed_loop_reference_acceleration: "Reference Acceleration",
  localization_longitudinal_acceleration: "Longitudinal Acceleration",
  vehicle_yaw_rate: "Yaw Rate",
  steering_angle_speed: "Steering Angle Speed",
  steering_torque: "Steering Torque",
  accelerator_pedal_position: "Accelerator Pedal",
  driver_braking_active: "Brake Active",
  closed_loop_active: "Closed-loop Active",
};
const runTypeLabels = {
  shadow: "Shadow Mode",
  closed_loop: "Closed-loop",
  data_collection: "Data Collection",
};
const VEHICLE_SPEED_SIGNAL = "vehicle_speed";
const CLOSED_LOOP_ACTIVE_SIGNAL = "closed_loop_active";
const MOVING_SPEED_EPS = 0.05;
const runTypeConfigs = {
  shadow: {
    histogramFilter: "moving",
    charts: [
      chartConfig("lateral-error", "Rollout Lateral Error", "lateral error [m]", [
        ["rollout_rmse", "RMSE"],
        ["rollout_mae", "MAE"],
      ]),
      chartConfig("policy-station-error", "Policy Rollout Station Error", "station error [m]", [
        ["policy_rollout_station_rmse", "RMSE"],
        ["policy_rollout_station_mae", "MAE"],
      ]),
      chartConfig("sim-position-error-1", "Simulator Rollout Position Error 1", "distance error [m]", [
        ["sim_rollout_position_ade", "ADE"],
        ["sim_rollout_position_fde", "FDE"],
      ]),
      chartConfig("sim-position-error-2", "Simulator Rollout Position Error 2", "distance error [m]", [
        ["sim_rollout_position_ade_y", "ADE_Y"],
        ["sim_rollout_position_ade_x", "ADE_X"],
      ]),
    ],
  },
  closed_loop: {
    histogramFilter: "closed_loop_active",
    charts: [
      chartConfig("closed-lateral-error", "Lateral Tracking Error", "lateral error [m]", [
        ["closed_loop_lateral_error", "Lateral Error"],
      ], { symmetricY: true }),
      chartConfig("closed-speed-tracking", "Speed Tracking", "speed [m/s]", [
        ["closed_loop_actual_speed", "Actual"],
        ["closed_loop_reference_speed", "Reference"],
      ]),
      chartConfig("closed-speed-error", "Speed Tracking Error", "speed error [m/s]", [
        ["closed_loop_speed_tracking_error", "Reference - Actual"],
      ], { symmetricY: true }),
      chartConfig("closed-station-error", "Station Tracking Error", "station error [m]", [
        ["closed_loop_station_error", "Station Error"],
      ], { symmetricY: true }),
      chartConfig("closed-steering-control", "Steering Control", "steering angle [deg]", [
        ["closed_loop_target_angle", "Target"],
        ["actual_steering_angle", "Actual"],
      ], { symmetricY: true }),
      chartConfig(
        "closed-longitudinal-command",
        "Longitudinal Control Command",
        "braking deceleration [m/s²]",
        [
          ["closed_loop_target_acceleration", "Target Braking Deceleration", "left"],
          ["closed_loop_target_torque", "Target Drive Torque", "right"],
        ],
        {
          symmetricY: true,
          rightYAxisTitle: "drive torque [Nm]",
          rightYMaxInputId: "closed-longitudinal-command-right-ymax-input",
          rightSymmetricY: true,
        },
      ),
      chartConfig("closed-path-curvature", "Path Curvature", "curvature [1/m]", [
        ["closed_loop_path_curvature", "Path Curvature"],
      ], { symmetricY: true }),
      chartConfig("closed-reference-acceleration", "Reference Acceleration", "acceleration [m/s²]", [
        ["closed_loop_reference_acceleration", "Reference Acceleration"],
      ], { symmetricY: true }),
    ],
  },
  data_collection: {
    histogramFilter: "none",
    charts: [
      chartConfig("collection-speed", "Vehicle Speed", "speed [km/h]", [
        ["vehicle_speed", "Vehicle Speed"],
      ]),
      chartConfig("collection-yaw-rate", "Yaw Rate", "yaw rate [deg/s]", [
        ["vehicle_yaw_rate", "Yaw Rate"],
      ], { symmetricY: true }),
      chartConfig("collection-steering-angle", "Steering Angle", "steering angle [deg]", [
        ["actual_steering_angle", "Steering Angle"],
      ], { symmetricY: true }),
      chartConfig("collection-longitudinal-acceleration", "Longitudinal Acceleration", "longitudinal acceleration [m/s²]", [
        ["localization_longitudinal_acceleration", "Longitudinal Acceleration"],
      ], { symmetricY: true }),
    ],
  },
};
let metricChartConfigs = [];
const ACTIVATION_MAX_AGE_NS = 200 * 1e6;
const TILE_URL_TEMPLATE = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_SIZE = 256;
const WEB_MERCATOR_LIMIT = 20037508.342789244;
const WEB_MERCATOR_WORLD_SIZE = WEB_MERCATOR_LIMIT * 2;
const MAX_MAP_TILES = 96;
const TRAJECTORY_VIEW_PADDING_RATIO = 0.5;
const MAP_TILE_PREFETCH_PADDING_RATIO = 0.5;
const GCJ_A = 6378245.0;
const GCJ_EE = 0.006693421622965943;
const MIN_LINE_CHART_WINDOW_NS = 1e6;
const LINE_CHART_LOD_POINTS_PER_PIXEL = 4;
const MAX_LINE_CHART_LOD_CACHE_ENTRIES = 96;
const TIME_TICK_STEPS_NS = [
  1e6, 2e6, 5e6, 10e6, 20e6, 50e6,
  100e6, 200e6, 500e6,
  1e9, 2e9, 5e9, 10e9, 15e9, 30e9,
  60e9, 120e9, 300e9, 600e9, 900e9, 1800e9, 3600e9,
];
const TRAJECTORY_FOCUS_ZOOM = 10;
const HISTOGRAM_BIN_COUNT = 40;
const CLOSED_COMPARE_HISTOGRAMS = [
  {
    key: "closed-loop-lateral-error",
    signal: "closed_loop_lateral_error",
    chartId: "compare-closed-lateral-error-histogram-chart",
    inputId: "compare-closed-lateral-error-xmax-input",
    signalLabel: "lateral error [m]",
  },
  {
    key: "closed-loop-speed-error",
    signal: "closed_loop_speed_tracking_error",
    chartId: "compare-closed-speed-error-histogram-chart",
    inputId: "compare-closed-speed-error-xmax-input",
    signalLabel: "speed error [m/s]",
  },
  {
    key: "closed-loop-station-error",
    signal: "closed_loop_station_error",
    chartId: "compare-closed-station-error-histogram-chart",
    inputId: "compare-closed-station-error-xmax-input",
    signalLabel: "station error [m]",
  },
];

function closedCompareHistogramConfigs() {
  return CLOSED_COMPARE_HISTOGRAMS;
}

function chartConfig(key, title, yAxisTitle, series, options = {}) {
  return {
    id: `${key}-chart`,
    title,
    yMaxInputId: `${key}-ymax-input`,
    yAxisTitle,
    series: series.map(([signal, name, axis = "left"]) => ({ signal, name, axis })),
    ...options,
  };
}

document.addEventListener("DOMContentLoaded", () => {
  bindNavigation();
  bindImportForm();
  bindDirectoryBrowser();
  bindHistogramControls();
  bindCompareHistogramControls();
  bindClosedCompareHistogramControls();
  bindCompareModeControls();
  document.getElementById("run-select").addEventListener("change", (event) => {
    state.detailAbortController?.abort();
    state.histogramRenderVersion += 1;
    cancelHistogramAnimationFrame();
    state.selectedRunId = Number(event.target.value);
    state.trajectoryColorSignal = null;
    state.histogramSignal = null;
    state.trajectoryView = defaultTrajectoryView();
    state.metricTimeView = null;
    state.metricTimeHoverNs = null;
    state.lineChartViews = {};
    resetMetricTimeRendering();
    if (state.activeView === "detail") renderDetail();
  });
  document.getElementById("trajectory-color-select").addEventListener("change", (event) => {
    state.trajectoryColorSignal = event.target.value;
    renderTrajectoryColorOnly();
  });
  document.getElementById("histogram-metric-select").addEventListener("change", (event) => {
    state.histogramSignal = event.target.value;
    renderHistogramOnly();
  });
  loadRuns();
});

function bindNavigation() {
  document.querySelectorAll(".nav").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".nav").forEach((item) => item.classList.remove("active"));
      document.querySelectorAll(".view").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      document.getElementById(`${button.dataset.view}-view`).classList.add("active");
      state.activeView = button.dataset.view;
      if (button.dataset.view === "detail") {
        renderDetail();
      } else if (button.dataset.view === "compare") {
        renderCompare();
      } else if (button.dataset.view === "overview") {
        renderOverview();
      }
    });
  });
}

function bindImportForm() {
  const form = document.getElementById("import-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type='submit']");
    button.disabled = true;
    setStatus("Importing run...");
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch("/api/runs/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Import failed");
      setStatus(`Imported ${payload.record_count} records, ${payload.scalar_samples} scalar samples.`);
      form.reset();
      await loadRuns(payload.run_id);
    } catch (error) {
      setStatus(error.message);
    } finally {
      button.disabled = false;
    }
  });
}

function bindDirectoryBrowser() {
  const browseButton = document.getElementById("browse-data-path");
  const modal = document.getElementById("directory-modal");
  if (!browseButton || !modal) return;
  const dataPathInput = document.getElementById("data-path-input");
  const pathInput = document.getElementById("directory-path-input");
  const closeButton = document.getElementById("directory-close");
  const cancelButton = document.getElementById("directory-cancel");
  const selectButton = document.getElementById("directory-select");
  const upButton = document.getElementById("directory-up");
  const homeButton = document.getElementById("directory-home");
  const goButton = document.getElementById("directory-go");

  browseButton.addEventListener("click", () => {
    modal.hidden = false;
    loadDirectory(dataPathInput.value.trim());
  });
  [closeButton, cancelButton].forEach((button) => {
    button.addEventListener("click", closeDirectoryBrowser);
  });
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeDirectoryBrowser();
  });
  selectButton.addEventListener("click", () => {
    if (state.directoryBrowser.path) {
      dataPathInput.value = state.directoryBrowser.path;
      closeDirectoryBrowser();
    }
  });
  upButton.addEventListener("click", () => {
    if (state.directoryBrowser.parent) loadDirectory(state.directoryBrowser.parent);
  });
  homeButton.addEventListener("click", () => {
    const home = state.directoryBrowser.shortcuts.find((item) => item.label === "Home");
    loadDirectory(home?.path || "");
  });
  goButton.addEventListener("click", () => {
    loadDirectory(pathInput.value.trim());
  });
  pathInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      loadDirectory(pathInput.value.trim());
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) closeDirectoryBrowser();
  });
}

function closeDirectoryBrowser() {
  const modal = document.getElementById("directory-modal");
  if (modal) modal.hidden = true;
}

async function loadDirectory(path) {
  const list = document.getElementById("directory-list");
  const pathInput = document.getElementById("directory-path-input");
  const upButton = document.getElementById("directory-up");
  list.textContent = "";
  list.appendChild(directoryMessage("Loading..."));
  try {
    const query = path ? `?path=${encodeURIComponent(path)}` : "";
    const payload = await fetchJson(`/api/directories${query}`);
    state.directoryBrowser = {
      path: payload.path,
      parent: payload.parent,
      shortcuts: payload.shortcuts || [],
    };
    pathInput.value = payload.path;
    upButton.disabled = !payload.parent;
    renderDirectoryShortcuts(payload.shortcuts || []);
    renderDirectoryEntries(payload.entries || []);
  } catch (error) {
    list.textContent = "";
    list.appendChild(directoryMessage(error.message));
  }
}

function renderDirectoryShortcuts(shortcuts) {
  const container = document.getElementById("directory-shortcuts");
  container.textContent = "";
  shortcuts.forEach((shortcut) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary-button";
    button.textContent = shortcut.label;
    button.addEventListener("click", () => loadDirectory(shortcut.path));
    container.appendChild(button);
  });
}

function renderDirectoryEntries(entries) {
  const list = document.getElementById("directory-list");
  list.textContent = "";
  if (!entries.length) {
    list.appendChild(directoryMessage("No subdirectories"));
    return;
  }
  entries.forEach((entry) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "directory-entry";
    button.textContent = `${entry.name}/`;
    button.title = entry.path;
    button.addEventListener("click", () => loadDirectory(entry.path));
    list.appendChild(button);
  });
}

function directoryMessage(message) {
  const item = document.createElement("div");
  item.className = "directory-empty";
  item.textContent = message;
  return item;
}

function bindLineChartControls() {
  metricChartConfigs.forEach((config) => {
    const symmetryInput = document.getElementById(`${config.id}-symmetry-input`);
    if (symmetryInput) {
      symmetryInput.addEventListener("change", () => {
        updateLineChartSymmetry(config, symmetryInput.checked);
      });
    }
    [
      [config.yMaxInputId, "left"],
      [config.rightYMaxInputId, "right"],
    ].forEach(([inputId, axis]) => {
      const input = document.getElementById(inputId);
      if (!input) return;
      input.addEventListener("change", () => updateLineChartYMax(config.id, input.value, axis));
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          updateLineChartYMax(config.id, input.value, axis);
          input.blur();
        }
      });
    });
  });
}

function renderMetricChartPanels(configs) {
  const container = document.getElementById("metric-chart-container");
  const signature = configs.map((config) => config.id).join("|");
  if (container.dataset.signature === signature) return;
  container.dataset.signature = signature;
  container.innerHTML = configs.map((config) => `
    <div class="panel">
      <div class="panel-head">
        <h2>${escapeHtml(config.title)}</h2>
        <div class="chart-y-controls${config.rightYMaxInputId ? " dual-axis" : ""}">
          ${config.symmetricY ? lineChartSymmetryInput(config) : ""}
          ${lineChartRangeInput(config.yMaxInputId, config.title, config.rightYAxisTitle ? "m/s²" : "")}
          ${config.rightYMaxInputId
            ? lineChartRangeInput(config.rightYMaxInputId, config.title, "Nm", "right")
            : ""}
        </div>
      </div>
      <svg id="${escapeHtml(config.id)}" class="chart combined-chart"></svg>
    </div>
  `).join("");
  bindLineChartControls();
}

function lineChartSymmetryInput(config) {
  const checked = lineChartSymmetryEnabled(config) ? " checked" : "";
  return `
    <label class="chart-symmetry-control" title="Keep zero centered on the y axis">
      <input
        id="${escapeHtml(config.id)}-symmetry-input"
        type="checkbox"
        aria-label="${escapeHtml(config.title)} y symmetry"
        ${checked}
      >
      <span>Y symmetry</span>
    </label>
  `;
}

function lineChartSymmetryEnabled(config) {
  return Boolean(config.symmetricY) && state.lineChartSymmetry[config.id] !== false;
}

function lineChartRangeInput(inputId, chartTitle, unit = "", axis = "left") {
  const axisLabel = axis === "right" ? "right y axis" : "y axis";
  return `
    <label class="chart-range-control chart-range-control-${axis}" title="${escapeHtml(axisLabel)} maximum">
      ${unit ? `<span>${escapeHtml(unit)}</span>` : ""}
      <input
        id="${escapeHtml(inputId)}"
        class="chart-range-input"
        type="number"
        min="0.000001"
        step="0.01"
        placeholder="Y max"
        aria-label="${escapeHtml(chartTitle)} ${escapeHtml(axisLabel)} maximum"
      >
    </label>
  `;
}

function bindHistogramControls() {
  const input = document.getElementById("histogram-xmax-input");
  input.addEventListener("change", () => updateHistogramXMax(input.value));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      updateHistogramXMax(input.value);
      input.blur();
    }
  });
}

function bindCompareHistogramControls() {
  const input = document.getElementById("compare-histogram-xmax-input");
  const select = document.getElementById("compare-histogram-metric-select");
  input.addEventListener("change", () => updateCompareHistogramXMax(input.value));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      updateCompareHistogramXMax(input.value);
      input.blur();
    }
  });
  select.addEventListener("change", (event) => {
    if (state.compareMode !== "shadow") return;
    state.compareHistogramSignal = event.target.value;
    renderCompare();
  });
}

function bindClosedCompareHistogramControls() {
  closedCompareHistogramConfigs().forEach((config) => {
    const input = document.getElementById(config.inputId);
    input.addEventListener("change", () => updateClosedCompareHistogramXMax(config.key, input.value));
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      updateClosedCompareHistogramXMax(config.key, input.value);
      input.blur();
    });
  });
}

function bindCompareModeControls() {
  document.querySelectorAll("[data-compare-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.compareMode;
      if (!mode || mode === state.compareMode) return;
      state.compareMode = mode;
      state.compareRenderVersion += 1;
      state.compareAbortController?.abort();
      renderComparePicker();
      renderCompare();
    });
  });
}

function updateLineChartYMax(chartId, value, axis = "left") {
  const numeric = Number(value);
  const view = state.lineChartViews[chartId];
  if (!view || !Number.isFinite(numeric) || numeric <= 0) {
    redrawStoredLineChart(chartId);
    return;
  }
  if (axis === "right") {
    view.rightYMax = numeric;
  } else {
    view.yMax = numeric;
  }
  redrawStoredLineChart(chartId);
}

function updateLineChartSymmetry(config, enabled) {
  state.lineChartSymmetry[config.id] = enabled;
  const chartData = state.lineChartData[config.id];
  if (!chartData) return;
  chartData.options.symmetricY = enabled;
  if (config.rightSymmetricY) {
    chartData.options.rightSymmetricY = enabled;
  }
  delete state.lineChartViews[config.id];
  redrawStoredLineChart(config.id);
  if (state.metricTimeHoverNs !== null) {
    updateMetricTimeCursors(state.metricTimeHoverNs);
  }
}

function updateHistogramXMax(value) {
  const data = state.histogramData;
  if (!data) return;
  const view = state.histogramViews[data.viewKey];
  if (!view) return;
  if (String(value).trim() === "") {
    view.userSet = false;
    view.xMax = view.dataMax;
    redrawStoredHistogram();
    return;
  }
  const numeric = Number(value);
  const invalid = view.symmetric ? numeric <= 0 : numeric <= view.xMin;
  if (!Number.isFinite(numeric) || invalid) {
    setHistogramXMaxInput(view.xMax, false);
    return;
  }
  view.xMax = numeric;
  view.userSet = true;
  redrawStoredHistogram();
}

function updateCompareHistogramXMax(value) {
  const data = state.compareHistogramData;
  if (!data) return;
  const view = state.compareHistogramViews[data.signalKey];
  if (!view) return;
  if (String(value).trim() === "") {
    view.userSet = false;
    view.xMax = view.dataMax;
    redrawStoredCompareHistogram();
    return;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    redrawStoredCompareHistogram();
    return;
  }
  view.xMax = numeric;
  view.userSet = true;
  redrawStoredCompareHistogram();
}

function updateClosedCompareHistogramXMax(signalKey, value) {
  const data = state.closedCompareHistogramData[signalKey];
  const view = state.compareHistogramViews[signalKey];
  if (!data || !view) return;
  if (String(value).trim() === "") {
    view.userSet = false;
    view.xMax = view.dataMax;
    redrawClosedCompareHistogram(signalKey);
    return;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    redrawClosedCompareHistogram(signalKey);
    return;
  }
  view.xMax = numeric;
  view.userSet = true;
  redrawClosedCompareHistogram(signalKey);
}

function redrawStoredHistogram() {
  const data = state.histogramData;
  if (!data) return;
  cancelHistogramAnimationFrame();
  drawHistogramChart(data.id, data.sortedValues, data.options);
}

function redrawStoredCompareHistogram() {
  const data = state.compareHistogramData;
  if (!data) return;
  cancelCompareHistogramAnimationFrame();
  drawStoredCompareHistogram(data);
}

function redrawClosedCompareHistogram(signalKey) {
  const data = state.closedCompareHistogramData[signalKey];
  if (!data) return;
  cancelClosedCompareHistogramAnimationFrame(signalKey);
  drawClosedLoopCompareHistogramChart(data.id, data.runs, data.options);
}

function scheduleHistogramRedraw() {
  if (state.histogramAnimationFrame !== null) return;
  state.histogramAnimationFrame = requestAnimationFrame(() => {
    state.histogramAnimationFrame = null;
    const data = state.histogramData;
    if (data) drawHistogramChart(data.id, data.sortedValues, data.options);
  });
}

function cancelHistogramAnimationFrame() {
  if (state.histogramAnimationFrame === null) return;
  cancelAnimationFrame(state.histogramAnimationFrame);
  state.histogramAnimationFrame = null;
}

function scheduleCompareHistogramRedraw() {
  if (state.compareHistogramAnimationFrame !== null) return;
  state.compareHistogramAnimationFrame = requestAnimationFrame(() => {
    state.compareHistogramAnimationFrame = null;
    const data = state.compareHistogramData;
    if (data) drawStoredCompareHistogram(data);
  });
}

function scheduleClosedCompareHistogramRedraw(signalKey) {
  if (state.closedCompareHistogramAnimationFrames[signalKey] !== undefined) return;
  state.closedCompareHistogramAnimationFrames[signalKey] = requestAnimationFrame(() => {
    delete state.closedCompareHistogramAnimationFrames[signalKey];
    const data = state.closedCompareHistogramData[signalKey];
    if (data) drawClosedLoopCompareHistogramChart(data.id, data.runs, data.options);
  });
}

function cancelClosedCompareHistogramAnimationFrame(signalKey) {
  const frame = state.closedCompareHistogramAnimationFrames[signalKey];
  if (frame === undefined) return;
  cancelAnimationFrame(frame);
  delete state.closedCompareHistogramAnimationFrames[signalKey];
}

function drawStoredCompareHistogram(data) {
  if (data.options.mode === "closed_loop") {
    drawClosedLoopCompareHistogramChart(data.id, data.runs, data.options);
    return;
  }
  drawCompareHistogramChart(data.id, data.runs, data.options);
}

function cancelCompareHistogramAnimationFrame() {
  if (state.compareHistogramAnimationFrame === null) return;
  cancelAnimationFrame(state.compareHistogramAnimationFrame);
  state.compareHistogramAnimationFrame = null;
}

function redrawStoredLineChart(chartId) {
  const data = state.lineChartData[chartId];
  if (!data) return;
  drawLineChart(chartId, data.series, data.valueKey, data.options);
}

function redrawLineChartXGroup(chartId) {
  const data = state.lineChartData[chartId];
  if (data?.options?.sharedXGroup !== "metric-time") {
    redrawStoredLineChart(chartId);
    return;
  }
  scheduleMetricTimeRedraw();
}

function scheduleMetricTimeRedraw() {
  if (state.metricTimeAnimationFrame !== null) return;
  state.metricTimeAnimationFrame = requestAnimationFrame(() => {
    state.metricTimeAnimationFrame = null;
    metricChartConfigs.forEach((config) => {
      redrawLineChartXOnly(config.id);
    });
    if (state.metricTimeHoverNs !== null) {
      updateMetricTimeCursors(state.metricTimeHoverNs);
    }
  });
}

function cancelMetricTimeAnimationFrame() {
  if (state.metricTimeAnimationFrame === null) return;
  cancelAnimationFrame(state.metricTimeAnimationFrame);
  state.metricTimeAnimationFrame = null;
}

function resetMetricTimeRendering() {
  cancelMetricTimeAnimationFrame();
  state.lineChartRenderers = {};
  state.lineChartLodCache.clear();
}

async function loadRuns(preferredId = null) {
  state.runs = await fetchJson("/api/runs");
  if (preferredId) {
    state.selectedRunId = preferredId;
  } else if (!state.selectedRunId && state.runs.length) {
    state.selectedRunId = state.runs[0].id;
  }
  renderRunSelect();
  renderOverview();
  renderComparePicker();
  if (state.activeView === "detail") await renderDetail();
}

function renderRunSelect() {
  const select = document.getElementById("run-select");
  select.innerHTML = "";
  state.runs.forEach((run) => {
    const option = document.createElement("option");
    option.value = run.id;
    option.textContent = `${run.name} (${run.version_tag}) · ${runTypeLabel(run.run_type)}`;
    select.appendChild(option);
  });
  if (state.selectedRunId) select.value = String(state.selectedRunId);
}

async function renderDetail() {
  const renderVersion = ++state.detailRenderVersion;
  const run = state.runs.find((item) => item.id === state.selectedRunId);
  const runConfig = runTypeConfigs[run?.run_type] || runTypeConfigs.shadow;
  if (state.activeRunType !== run?.run_type || state.activeRunId !== run?.id) {
    state.activeRunType = run?.run_type || null;
    state.activeRunId = run?.id || null;
    state.metricTimeView = null;
    state.metricTimeHoverNs = null;
    state.lineChartData = {};
    state.lineChartViews = {};
    resetMetricTimeRendering();
    state.trajectoryColorSignal = null;
    state.histogramSignal = null;
    state.currentDetail = null;
  }
  metricChartConfigs = run ? runConfig.charts : [];
  renderMetricChartPanels(metricChartConfigs);
  renderSummary(run);
  if (!run) {
    clearMetricCharts();
    clearChart("histogram-chart");
    setHistogramXMaxInput(null, true);
    clearChart("trajectory-chart");
    state.trajectoryPlot = null;
    state.trajectoryView = defaultTrajectoryView();
    state.metricTimeView = null;
    state.metricTimeHoverNs = null;
    state.lineChartViews = {};
    resetMetricTimeRendering();
    renderTrajectoryColorSelect([], runConfig);
    renderHistogramMetricSelect([], runConfig);
    return;
  }
  const metricSignals = unique([
    ...metricChartConfigs.flatMap((config) => config.series.map((item) => item.signal)),
  ].filter(Boolean));
  const detailSignals = runConfig.histogramFilter === "closed_loop_active"
    ? unique([...metricSignals, CLOSED_LOOP_ACTIVE_SIGNAL])
    : metricSignals;
  let detail = detailCacheGet(run.id);
  if (!detail) {
    state.detailAbortController?.abort();
    state.detailAbortController = new AbortController();
    const query = new URLSearchParams({
      signals: detailSignals.join(","),
      max_points: "0",
      trajectory: "1",
    });
    try {
      detail = await fetchJson(`/api/runs/${run.id}/detail?${query}`, {
        signal: state.detailAbortController.signal,
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      throw error;
    }
    detail.baseSeries = detail.series;
    detail.displaySeries = detail.series;
    detail.histogramValues = {};
    detailCacheSet(run.id, detail);
  } else if (!detail.histogramValues) {
    detail.histogramValues = {};
  }
  if (renderVersion !== state.detailRenderVersion) return;
  state.currentDetail = detail;
  renderTrajectoryColorSelect(detail.signals, runConfig);
  renderHistogramMetricSelect(detail.signals, runConfig);
  paintDetail(runConfig);
  await renderHistogramOnly();
}

function detailCacheGet(runId) {
  if (!state.detailCache.has(runId)) return null;
  const value = state.detailCache.get(runId);
  state.detailCache.delete(runId);
  state.detailCache.set(runId, value);
  return value;
}

function detailCacheSet(runId, detail) {
  state.detailCache.delete(runId);
  state.detailCache.set(runId, detail);
  while (state.detailCache.size > 4) {
    state.detailCache.delete(state.detailCache.keys().next().value);
  }
}

function paintDetail(runConfig) {
  const detail = state.currentDetail;
  if (!detail) return;
  const validitySeries = runConfig.histogramFilter === "closed_loop_active"
    ? detail.displaySeries[CLOSED_LOOP_ACTIVE_SIGNAL] || []
    : [];
  drawMetricCharts(detail.displaySeries, validitySeries, runConfig.histogramFilter, detail.domain);
  const colorSignal = state.trajectoryColorSignal;
  drawTrajectory("trajectory-chart", detail.trajectory || [], {
    colorSignal,
    colorSeries: detail.baseSeries[colorSignal] || [],
    colorLabel: signalDisplayName(colorSignal),
  });
}

async function renderTrajectoryColorOnly() {
  const run = state.runs.find((item) => item.id === state.selectedRunId);
  const detail = state.currentDetail;
  const signal = state.trajectoryColorSignal;
  if (!run || !detail || !signal) return;
  if (!detail.baseSeries[signal]) {
    const query = new URLSearchParams({
      signals: signal,
      max_points: "0",
      trajectory: "0",
    });
    const payload = await fetchJson(`/api/runs/${run.id}/detail?${query}`);
    detail.baseSeries[signal] = payload.series[signal] || [];
  }
  drawTrajectory("trajectory-chart", detail.trajectory || [], {
    colorSignal: signal,
    colorSeries: detail.baseSeries[signal] || [],
    colorLabel: signalDisplayName(signal),
  });
}

async function renderHistogramOnly() {
  const run = state.runs.find((item) => item.id === state.selectedRunId);
  const detail = state.currentDetail;
  const signal = state.histogramSignal;
  if (!run || !detail || !signal || state.activeView !== "detail") return;
  const renderVersion = ++state.histogramRenderVersion;
  let sortedValues = detail.histogramValues[signal];
  if (!sortedValues) {
    if (run.run_type === "shadow") {
      clearChart("histogram-chart");
      setHistogramXMaxInput(null, true);
      const payload = await fetchJson(
        `/api/runs/${run.id}/histogram-values?signal=${encodeURIComponent(signal)}`,
      );
      sortedValues = numericValues(payload.values);
    } else {
      const runConfig = runTypeConfigs[run.run_type] || runTypeConfigs.shadow;
      const metricSeries = detail.baseSeries[signal] || [];
      const validitySeries = runConfig.histogramFilter === "closed_loop_active"
        ? detail.baseSeries[CLOSED_LOOP_ACTIVE_SIGNAL] || []
        : [];
      sortedValues = metricValuesForHistogram(
        metricSeries,
        validitySeries,
        runConfig.histogramFilter,
      ).sort((a, b) => a - b);
    }
    detail.histogramValues[signal] = sortedValues;
  }
  if (
    renderVersion !== state.histogramRenderVersion
    || state.selectedRunId !== run.id
    || state.histogramSignal !== signal
  ) {
    return;
  }
  drawHistogramChart("histogram-chart", sortedValues, {
    viewKey: `${run.id}:${signal}`,
    signalKey: signal,
    signalLabel: signalDisplayName(signal),
    filterMode: runTypeConfigs[run.run_type]?.histogramFilter || "none",
  });
}

function drawMetricCharts(metricSeries, validitySeries = [], filterMode = "none", domain = null) {
  const displaySeries = filterMode === "closed_loop_active"
    ? Object.fromEntries(Object.entries(metricSeries).map(([key, points]) => [
      key,
      gateSeriesByPolicyActivation(points, validitySeries),
    ]))
    : metricSeries;
  prepareMetricTimeView(displaySeries, domain);
  metricChartConfigs.forEach((config) => {
    const symmetricY = lineChartSymmetryEnabled(config);
    drawLineChart(
      config.id,
      config.series.map((item) => ({
        name: item.name,
        signal: item.signal,
        axis: item.axis,
        points: displaySeries[item.signal] || [],
      })),
      "value",
      {
        yAxisTitle: config.yAxisTitle,
        linkTrajectoryHover: true,
        interactiveX: true,
        sharedXGroup: "metric-time",
        yMaxInputId: config.yMaxInputId,
        symmetricY,
        rightYAxisTitle: config.rightYAxisTitle,
        rightYMaxInputId: config.rightYMaxInputId,
        rightSymmetricY: config.rightSymmetricY ? symmetricY : false,
      },
    );
  });
}

function clearMetricCharts() {
  metricChartConfigs.forEach((config) => {
    clearChart(config.id);
    setLineChartYInput(config.yMaxInputId, null, true);
    if (config.rightYMaxInputId) {
      setLineChartYInput(config.rightYMaxInputId, null, true);
    }
  });
}

function renderTrajectoryColorSelect(signals, runConfig = runTypeConfigs.shadow) {
  const metricSignals = trajectoryColorSignals(signals, runConfig);
  const select = document.getElementById("trajectory-color-select");
  if (!metricSignals.length) {
    select.innerHTML = `<option value="">No metric</option>`;
    select.disabled = true;
    state.trajectoryColorSignal = null;
    return;
  }
  select.disabled = false;
  const current = state.trajectoryColorSignal && metricSignals.some((item) => item.signal_key === state.trajectoryColorSignal)
    ? state.trajectoryColorSignal
    : metricSignals[0].signal_key;
  state.trajectoryColorSignal = current;
  select.innerHTML = metricSignals.map((item) => (
    `<option value="${escapeHtml(item.signal_key)}">${escapeHtml(signalDisplayName(item.signal_key))}</option>`
  )).join("");
  select.value = current;
}

function renderHistogramMetricSelect(signals, runConfig = runTypeConfigs.shadow) {
  const metricSignals = configuredMetricSignals(signals, runConfig);
  const select = document.getElementById("histogram-metric-select");
  if (!metricSignals.length) {
    select.innerHTML = `<option value="">No metric</option>`;
    select.disabled = true;
    state.histogramSignal = null;
    return null;
  }
  select.disabled = false;
  const current = state.histogramSignal && metricSignals.some((item) => item.signal_key === state.histogramSignal)
    ? state.histogramSignal
    : metricSignals[0].signal_key;
  state.histogramSignal = current;
  select.innerHTML = metricSignals.map((item) => (
    `<option value="${escapeHtml(item.signal_key)}">${escapeHtml(signalDisplayName(item.signal_key))}</option>`
  )).join("");
  select.value = current;
  return current;
}

function renderCompareHistogramMetricSelect(signalGroups) {
  const metricSignals = compareMetricSignals(signalGroups);
  const select = document.getElementById("compare-histogram-metric-select");
  if (!metricSignals.length) {
    select.innerHTML = `<option value="">No metric</option>`;
    select.disabled = true;
    state.compareHistogramSignal = null;
    return null;
  }
  select.disabled = false;
  const current = state.compareHistogramSignal && metricSignals.some((item) => item.signal_key === state.compareHistogramSignal)
    ? state.compareHistogramSignal
    : metricSignals[0].signal_key;
  state.compareHistogramSignal = current;
  select.innerHTML = metricSignals.map((item) => (
    `<option value="${escapeHtml(item.signal_key)}">${escapeHtml(signalDisplayName(item.signal_key))}</option>`
  )).join("");
  select.value = current;
  return current;
}

function compareMetricSignals(signalGroups) {
  if (!signalGroups.length) return [];
  const firstMetrics = metricDisplaySignals(signalGroups[0]);
  const available = signalGroups.map((signals) => new Set(metricDisplaySignals(signals).map((item) => item.signal_key)));
  return firstMetrics.filter((item) => available.every((signals) => signals.has(item.signal_key)));
}

function metricDisplaySignals(signals) {
  return signals.filter((item) => ![VEHICLE_SPEED_SIGNAL, CLOSED_LOOP_ACTIVE_SIGNAL].includes(item.signal_key));
}

function configuredMetricSignals(signals, runConfig) {
  const signalMap = new Map(signals.map((item) => [item.signal_key, item]));
  return unique(runConfig.charts.flatMap((config) => config.series.map((item) => item.signal)))
    .map((signalKey) => signalMap.get(signalKey))
    .filter(Boolean);
}

function trajectoryColorSignals(signals, runConfig) {
  const configured = configuredMetricSignals(signals, runConfig);
  const enableSignal = signals.find((item) => item.signal_key === CLOSED_LOOP_ACTIVE_SIGNAL);
  return enableSignal ? [...configured, enableSignal] : configured;
}

function renderSummary(run) {
  const container = document.getElementById("run-summary");
  if (!run) {
    container.innerHTML = "";
    return;
  }
  const metrics = [
    ["Run", run.name],
    ["Version", run.version_tag],
    ["Type", runTypeLabel(run.run_type)],
    ["Records", run.record_count],
    ["Time", `${run.start_time || "-"} to ${run.end_time || "-"}`],
  ];
  if (run.run_type === "shadow") {
    metrics.push(["Max RMSE", formatNumber(run.max_rmse)]);
    metrics.push(["Max MAE", formatNumber(run.max_mae)]);
  }
  container.innerHTML = metrics.map(([label, value]) => `
    <div class="metric">
      <div class="metric-label">${escapeHtml(label)}</div>
      <div class="metric-value">${escapeHtml(String(value))}</div>
    </div>
  `).join("");
}

function renderOverview() {
  const table = document.getElementById("overview-table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Run</th>
        <th>Version</th>
        <th>Type</th>
        <th>Status</th>
        <th>Records</th>
        <th>Start</th>
        <th>End</th>
        <th>Max RMSE</th>
        <th>Max MAE</th>
        <th>Actions</th>
      </tr>
    </thead>
    <tbody>
      ${state.runs.map((run) => `
        <tr data-run-id="${run.id}">
          <td>
            <input class="overview-edit-input" data-field="name" value="${escapeHtml(run.name)}" aria-label="Run name">
          </td>
          <td>
            <input class="overview-edit-input" data-field="version_tag" value="${escapeHtml(run.version_tag)}" aria-label="Version tag">
          </td>
          <td>${escapeHtml(runTypeLabel(run.run_type))}</td>
          <td>${escapeHtml(run.status)}</td>
          <td>${run.record_count}</td>
          <td>${escapeHtml(run.start_time || "-")}</td>
          <td>${escapeHtml(run.end_time || "-")}</td>
          <td>${run.run_type === "shadow" ? formatNumber(run.max_rmse) : "-"}</td>
          <td>${run.run_type === "shadow" ? formatNumber(run.max_mae) : "-"}</td>
          <td>
            <div class="overview-actions">
              <button class="overview-save-run" type="button" data-run-id="${run.id}">Save</button>
              <button class="overview-delete-run" type="button" data-run-id="${run.id}">Delete</button>
            </div>
          </td>
        </tr>
      `).join("")}
    </tbody>
  `;
  table.querySelectorAll(".overview-save-run").forEach((button) => {
    button.addEventListener("click", () => saveRunMetadata(Number(button.dataset.runId)));
  });
  table.querySelectorAll(".overview-delete-run").forEach((button) => {
    button.addEventListener("click", () => deleteRun(Number(button.dataset.runId)));
  });
  table.querySelectorAll(".overview-edit-input").forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        const row = input.closest("tr");
        saveRunMetadata(Number(row.dataset.runId));
      }
    });
  });
}

async function saveRunMetadata(runId) {
  const row = document.querySelector(`#overview-table tr[data-run-id="${runId}"]`);
  if (!row) return;
  const button = row.querySelector(".overview-save-run");
  const name = row.querySelector("[data-field='name']").value.trim();
  const versionTag = row.querySelector("[data-field='version_tag']").value.trim();
  const status = document.getElementById("overview-status");
  if (!name || !versionTag) {
    status.textContent = "Run name and version are required.";
    return;
  }
  button.disabled = true;
  button.textContent = "Saving";
  status.textContent = "";
  try {
    const response = await fetch(`/api/runs/${runId}/metadata`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, version_tag: versionTag }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Save failed");
    const run = state.runs.find((item) => item.id === runId);
    if (run) {
      run.name = payload.name;
      run.version_tag = payload.version_tag;
    }
    renderRunSelect();
    renderOverview();
    renderComparePicker();
    if (state.selectedRunId === runId) {
      state.detailCache.delete(runId);
      state.activeRunType = null;
      if (state.activeView === "detail") await renderDetail();
    }
    status.textContent = `Saved ${payload.name}.`;
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
    button.textContent = "Save";
  }
}

async function deleteRun(runId) {
  const run = state.runs.find((item) => item.id === runId);
  if (!run) return;
  const confirmed = window.confirm(
    `Delete "${run.name}" from PerfBoard?\n\nParsed data will be removed. Original record files will not be deleted.`,
  );
  if (!confirmed) return;
  const row = document.querySelector(`#overview-table tr[data-run-id="${runId}"]`);
  const button = row?.querySelector(".overview-delete-run");
  const status = document.getElementById("overview-status");
  if (button) {
    button.disabled = true;
    button.textContent = "Deleting";
  }
  status.textContent = "";
  try {
    const response = await fetch(`/api/runs/${runId}`, { method: "DELETE" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Delete failed");
    state.detailCache.delete(runId);
    if (state.selectedRunId === runId) {
      state.selectedRunId = null;
      state.activeRunId = null;
      state.currentDetail = null;
    }
    await loadRuns();
    status.textContent = `Deleted ${run.name}. Original record files were not changed.`;
  } catch (error) {
    status.textContent = error.message;
    if (button) {
      button.disabled = false;
      button.textContent = "Delete";
    }
  }
}

function renderComparePicker() {
  const container = document.getElementById("compare-picker");
  const mode = state.compareMode;
  const eligibleRuns = state.runs.filter((run) => run.run_type === mode);
  const selectedIds = state.compareSelections[mode];
  document.querySelectorAll("[data-compare-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.compareMode === mode);
  });
  const shadowMode = mode === "shadow";
  document.getElementById("compare-shadow-panels").hidden = !shadowMode;
  document.getElementById("compare-shadow-histogram-panel").hidden = !shadowMode;
  document.getElementById("compare-closed-histograms").hidden = shadowMode;
  document.getElementById("compare-histogram-metric-select").hidden = !shadowMode;
  document.getElementById("compare-histogram-title").textContent = "Histogram";
  container.innerHTML = "";
  for (let i = 0; i < 4; i += 1) {
    const select = document.createElement("select");
    select.innerHTML = `<option value="">Select run ${i + 1}</option>` + eligibleRuns.map((run) => (
      `<option value="${run.id}">${escapeHtml(run.name)} (${escapeHtml(run.version_tag)})</option>`
    )).join("");
    const selectedId = String(selectedIds[i] || "");
    if (selectedId && eligibleRuns.some((run) => String(run.id) === selectedId)) {
      select.value = selectedId;
    }
    select.addEventListener("change", (event) => {
      state.compareSelections[mode][i] = event.target.value;
      renderCompare();
    });
    container.appendChild(select);
  }
  if (shadowMode) {
    renderCompareHistogramMetricSelect([]);
    clearChart("compare-histogram-chart");
    setCompareHistogramXMaxInput(null, true);
  } else {
    clearClosedCompareHistogramCharts();
  }
}

async function renderCompare() {
  const renderVersion = ++state.compareRenderVersion;
  state.compareAbortController?.abort();
  const controller = new AbortController();
  state.compareAbortController = controller;
  const mode = state.compareMode;
  const ids = state.compareSelections[mode].map(Number).filter(Boolean).slice(0, 4);
  const uniqueIds = [...new Set(ids)].filter((id) => (
    state.runs.some((run) => run.id === id && run.run_type === mode)
  ));
  if (mode === "closed_loop") {
    clearChart("compare-rmse-chart");
    clearChart("compare-mae-chart");
    await renderClosedLoopCompareHistograms(uniqueIds, { renderVersion, signal: controller.signal });
    return;
  }
  const rmseSeries = [];
  const maeSeries = [];
  const compareHistogramIds = uniqueIds.slice(0, 2);
  try {
    const series = await Promise.all(uniqueIds.map(async (id) => {
      const run = state.runs.find((item) => item.id === id);
      if (!run || run.run_type !== "shadow") return null;
      const [rmse, mae] = await Promise.all([
        fetchJson(`/api/runs/${id}/series?signal=rollout_rmse`, { signal: controller.signal }),
        fetchJson(`/api/runs/${id}/series?signal=rollout_mae`, { signal: controller.signal }),
      ]);
      return { name: run.name, rmse, mae };
    }));
    if (renderVersion !== state.compareRenderVersion || state.compareMode !== "shadow") return;
    series.filter(Boolean).forEach((item) => {
      rmseSeries.push({ name: item.name, points: item.rmse });
      maeSeries.push({ name: item.name, points: item.mae });
    });
  } catch (error) {
    if (error.name === "AbortError") return;
    throw error;
  }
  drawLineChart("compare-rmse-chart", rmseSeries, "value", { yAxisTitle: "lateral error [m]" });
  drawLineChart("compare-mae-chart", maeSeries, "value", { yAxisTitle: "lateral error [m]" });
  await renderCompareHistogram(compareHistogramIds, { renderVersion, signal: controller.signal });
}

async function renderCompareHistogram(runIds, requestOptions = {}) {
  const selectedRuns = runIds
    .map((id) => state.runs.find((item) => item.id === id))
    .filter((run) => run?.run_type === "shadow");
  if (!selectedRuns.length) {
    renderCompareHistogramMetricSelect([]);
    drawCompareHistogramChart("compare-histogram-chart", [], {
      signalKey: null,
      signalLabel: "",
      emptyMessage: "Select two runs",
    });
    return;
  }
  let signalGroups;
  try {
    signalGroups = await Promise.all(selectedRuns.map((run) => (
      fetchJson(`/api/runs/${run.id}/signals`, { signal: requestOptions.signal })
    )));
  } catch (error) {
    if (error.name === "AbortError") return;
    throw error;
  }
  if (requestOptions.renderVersion !== undefined && requestOptions.renderVersion !== state.compareRenderVersion) return;
  const histogramSignal = renderCompareHistogramMetricSelect(signalGroups);
  if (selectedRuns.length < 2 || !histogramSignal) {
    drawCompareHistogramChart("compare-histogram-chart", [], {
      signalKey: histogramSignal,
      signalLabel: signalDisplayName(histogramSignal),
      emptyMessage: selectedRuns.length < 2 ? "Select two runs" : "No metric",
    });
    return;
  }
  let runs;
  try {
    runs = await Promise.all(selectedRuns.map(async (run) => {
      const [metricSeries, speedSeries] = await Promise.all([
        fetchJson(`/api/runs/${run.id}/series?signal=${encodeURIComponent(histogramSignal)}`, { signal: requestOptions.signal }),
        fetchJson(`/api/runs/${run.id}/series?signal=${encodeURIComponent(VEHICLE_SPEED_SIGNAL)}`, { signal: requestOptions.signal }),
      ]);
      return {
        id: run.id,
        name: run.name,
        metricSeries,
        speedSeries,
      };
    }));
  } catch (error) {
    if (error.name === "AbortError") return;
    throw error;
  }
  if (requestOptions.renderVersion !== undefined && requestOptions.renderVersion !== state.compareRenderVersion) return;
  drawCompareHistogramChart("compare-histogram-chart", runs, {
    signalKey: histogramSignal,
    signalLabel: signalDisplayName(histogramSignal),
  });
}

async function renderClosedLoopCompareHistograms(runIds, requestOptions = {}) {
  const selectedRuns = runIds
    .map((id) => state.runs.find((item) => item.id === id))
    .filter((run) => run?.run_type === "closed_loop");
  if (selectedRuns.length < 2) {
    closedCompareHistogramConfigs().forEach((config) => {
      drawClosedLoopCompareHistogramChart(config.chartId, [], {
        ...config,
        mode: "closed_loop",
        emptyMessage: "Select at least two runs",
      });
    });
    return;
  }
  try {
    const histogramRuns = await Promise.all(closedCompareHistogramConfigs().map(async (config) => {
      const runs = await Promise.all(selectedRuns.map(async (run) => {
        const payload = await fetchJson(
          `/api/runs/${run.id}/histogram-values?signal=${encodeURIComponent(config.signal)}`,
          { signal: requestOptions.signal },
        );
        return { id: run.id, name: run.name, sortedValues: numericValues(payload.values) };
      }));
      return { config, runs };
    }));
    if (requestOptions.renderVersion !== state.compareRenderVersion || state.compareMode !== "closed_loop") return;
    histogramRuns.forEach(({ config, runs }) => {
      drawClosedLoopCompareHistogramChart(config.chartId, runs, { ...config, mode: "closed_loop" });
    });
  } catch (error) {
    if (error.name === "AbortError") return;
    throw error;
  }
}

function lineChartView(id, fullMinX, fullMaxX, dataMaxY) {
  const fullRange = Math.max(1, fullMaxX - fullMinX);
  let view = state.lineChartViews[id];
  if (!view || view.fullMinX !== fullMinX || view.fullMaxX !== fullMaxX) {
    view = {
      fullMinX,
      fullMaxX,
      xMin: fullMinX,
      xMax: fullMaxX,
      yMax: Math.max(1e-9, dataMaxY),
    };
    state.lineChartViews[id] = view;
  }
  view.yMax = Math.max(1e-9, Number(view.yMax) || dataMaxY);
  if (view.xMax - view.xMin > fullRange || view.xMin < fullMinX || view.xMax > fullMaxX) {
    setLineChartXDomain(id, view.xMin, view.xMax);
  }
  return view;
}

function prepareMetricTimeView(metricSeries, domain = null) {
  let dataMinX = Infinity;
  let dataMaxX = -Infinity;
  metricChartConfigs
    .flatMap((config) => config.series.map((item) => item.signal))
    .forEach((signalKey) => {
      (metricSeries[signalKey] || []).forEach((point) => {
        const timestampNs = Number(point.timestamp_ns);
        if (!Number.isFinite(timestampNs)) return;
        dataMinX = Math.min(dataMinX, timestampNs);
        dataMaxX = Math.max(dataMaxX, timestampNs);
      });
    });
  if (!Number.isFinite(dataMinX) || !Number.isFinite(dataMaxX)) {
    state.metricTimeView = null;
    return;
  }
  const domainStart = Number(domain?.start_ns);
  const domainEnd = Number(domain?.end_ns);
  const fullMinX = Number.isFinite(domainStart) ? domainStart : dataMinX;
  const fullMaxX = Number.isFinite(domainEnd) ? domainEnd : dataMaxX;
  if (
    !state.metricTimeView ||
    state.metricTimeView.fullMinX !== fullMinX ||
    state.metricTimeView.fullMaxX !== fullMaxX
  ) {
    state.metricTimeView = {
      fullMinX,
      fullMaxX,
      xMin: fullMinX,
      xMax: fullMaxX,
    };
  }
  setMetricTimeXDomain(state.metricTimeView.xMin, state.metricTimeView.xMax);
}

function metricTimeChartView(id, dataMaxY, rightDataMaxY = null) {
  const shared = state.metricTimeView;
  if (!shared) return null;
  let view = state.lineChartViews[id];
  if (!view || view.fullMinX !== shared.fullMinX || view.fullMaxX !== shared.fullMaxX) {
    view = {
      fullMinX: shared.fullMinX,
      fullMaxX: shared.fullMaxX,
      xMin: shared.xMin,
      xMax: shared.xMax,
      yMax: Math.max(1e-9, dataMaxY),
      rightYMax: rightDataMaxY === null ? null : Math.max(1e-9, rightDataMaxY),
    };
    state.lineChartViews[id] = view;
  }
  view.fullMinX = shared.fullMinX;
  view.fullMaxX = shared.fullMaxX;
  view.xMin = shared.xMin;
  view.xMax = shared.xMax;
  view.yMax = Math.max(1e-9, Number(view.yMax) || dataMaxY);
  if (rightDataMaxY !== null) {
    view.rightYMax = Math.max(1e-9, Number(view.rightYMax) || rightDataMaxY);
  }
  return view;
}

function setLineChartXDomain(id, nextMin, nextMax) {
  if (state.lineChartData[id]?.options?.sharedXGroup === "metric-time") {
    setMetricTimeXDomain(nextMin, nextMax);
    return;
  }
  const view = state.lineChartViews[id];
  if (!view) return;
  let range = clampLineChartRange(nextMax - nextMin, view.fullMinX, view.fullMaxX);
  let xMin = nextMin;
  let xMax = xMin + range;
  if (xMin < view.fullMinX) {
    xMin = view.fullMinX;
    xMax = xMin + range;
  }
  if (xMax > view.fullMaxX) {
    xMax = view.fullMaxX;
    xMin = xMax - range;
  }
  view.xMin = xMin;
  view.xMax = xMax;
}

function setMetricTimeXDomain(nextMin, nextMax) {
  const view = state.metricTimeView;
  if (!view) return;
  let range = clampLineChartRange(nextMax - nextMin, view.fullMinX, view.fullMaxX);
  let xMin = nextMin;
  let xMax = xMin + range;
  if (xMin < view.fullMinX) {
    xMin = view.fullMinX;
    xMax = xMin + range;
  }
  if (xMax > view.fullMaxX) {
    xMax = view.fullMaxX;
    xMin = xMax - range;
  }
  view.xMin = xMin;
  view.xMax = xMax;
  syncMetricTimeLineViews();
}

function syncMetricTimeLineViews() {
  const shared = state.metricTimeView;
  if (!shared) return;
  metricChartConfigs.forEach((config) => {
    const view = state.lineChartViews[config.id];
    if (!view) return;
    view.fullMinX = shared.fullMinX;
    view.fullMaxX = shared.fullMaxX;
    view.xMin = shared.xMin;
    view.xMax = shared.xMax;
  });
}

function zoomLineChartAtTimestamp(id, timestampNs) {
  const view = state.lineChartViews[id];
  if (!view) return;
  const range = view.xMax - view.xMin;
  const nextRange = clampLineChartRange(range / 4, view.fullMinX, view.fullMaxX);
  setLineChartXDomain(id, timestampNs - nextRange / 2, timestampNs + nextRange / 2);
}

function clampLineChartRange(range, fullMinX, fullMaxX) {
  const fullRange = Math.max(1, fullMaxX - fullMinX);
  const minRange = Math.min(fullRange, MIN_LINE_CHART_WINDOW_NS);
  return clamp(Math.max(1, range), minRange, fullRange);
}

function setLineChartYInput(inputId, value, disabled) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.disabled = disabled;
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    input.value = "";
    return;
  }
  input.value = formatChartInputNumber(value);
}

function drawLineChart(id, series, valueKey, options = {}) {
  state.lineChartData[id] = { series, valueKey, options };
  delete state.lineChartRenderers[id];
  const svg = document.getElementById(id);
  const width = svg.clientWidth || 600;
  const height = svg.clientHeight || 320;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = "";
  clearChartWheelHandler(svg);
  svg.classList.remove("is-panning");
  const margin = lineChartMargin(options);
  const all = series.flatMap((item) => item.points);
  if (!all.length) {
    drawEmpty(svg, width, height, "No data");
    if (options.yMaxInputId) setLineChartYInput(options.yMaxInputId, null, true);
    return;
  }
  let fullMinX = Infinity;
  let fullMaxX = -Infinity;
  const leftSeries = series.filter((item) => item.axis !== "right");
  const rightSeries = series.filter((item) => item.axis === "right");
  const leftPoints = leftSeries.flatMap((item) => item.points);
  const rightPoints = rightSeries.flatMap((item) => item.points);
  let dataMinY = Infinity;
  let dataMaxY = -Infinity;
  let rightDataMinY = Infinity;
  let rightDataMaxY = -Infinity;
  all.forEach((point) => {
    const timestampNs = Number(point.timestamp_ns);
    if (Number.isFinite(timestampNs)) {
      fullMinX = Math.min(fullMinX, timestampNs);
      fullMaxX = Math.max(fullMaxX, timestampNs);
    }
  });
  leftPoints.forEach((point) => {
    const value = Number(point[valueKey]);
    if (Number.isFinite(value)) {
      dataMinY = Math.min(dataMinY, value);
      dataMaxY = Math.max(dataMaxY, value);
    }
  });
  rightPoints.forEach((point) => {
    const value = Number(point[valueKey]);
    if (Number.isFinite(value)) {
      rightDataMinY = Math.min(rightDataMinY, value);
      rightDataMaxY = Math.max(rightDataMaxY, value);
    }
  });
  const yExtent = options.symmetricY
    ? Math.max(Math.abs(dataMinY), Math.abs(dataMaxY))
    : dataMaxY;
  const hasRightAxis = rightPoints.length > 0 && Number.isFinite(rightDataMaxY);
  const rightYExtent = hasRightAxis
    ? options.rightSymmetricY
      ? Math.max(Math.abs(rightDataMinY), Math.abs(rightDataMaxY))
      : rightDataMaxY
    : null;
  const view = options.sharedXGroup === "metric-time"
    ? metricTimeChartView(id, yExtent, rightYExtent)
    : lineChartView(id, fullMinX, fullMaxX, yExtent);
  if (!view) {
    drawEmpty(svg, width, height, "No shared x domain");
    if (options.yMaxInputId) setLineChartYInput(options.yMaxInputId, null, true);
    return;
  }
  const maxY = view.yMax;
  const minY = options.symmetricY ? -maxY : Math.min(0, dataMinY);
  if (options.yMaxInputId) setLineChartYInput(options.yMaxInputId, maxY, false);
  const rightMaxY = hasRightAxis ? view.rightYMax : null;
  const rightMinY = hasRightAxis
    ? options.rightSymmetricY
      ? -rightMaxY
      : Math.min(0, rightDataMinY)
    : null;
  if (options.rightYMaxInputId) {
    setLineChartYInput(options.rightYMaxInputId, rightMaxY, !hasRightAxis);
  }
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const xScale = (x) => margin.left + ((x - view.xMin) / Math.max(1, view.xMax - view.xMin)) * plotW;
  const yScale = (y) => margin.top + (1 - ((y - minY) / Math.max(1e-12, maxY - minY))) * plotH;
  const rightYScale = (y) => margin.top + (
    1 - ((y - rightMinY) / Math.max(1e-12, rightMaxY - rightMinY))
  ) * plotH;

  drawAxes(
    svg,
    width,
    height,
    margin,
    minY,
    maxY,
    all,
    options.yAxisTitle,
    view.xMin,
    view.xMax,
    hasRightAxis
      ? { minY: rightMinY, maxY: rightMaxY, title: options.rightYAxisTitle }
      : null,
    { adaptive: options.sharedXGroup === "metric-time" },
  );
  const clipId = `${id}-plot-clip`;
  const defs = svgNode("defs", {});
  const clipPath = svgNode("clipPath", { id: clipId });
  clipPath.appendChild(svgNode("rect", {
    x: margin.left,
    y: margin.top,
    width: plotW,
    height: plotH,
  }));
  defs.appendChild(clipPath);
  svg.appendChild(defs);
  const plotGroup = svgNode("g", { "clip-path": `url(#${clipId})` });
  svg.appendChild(plotGroup);
  const pathElements = [];
  series.forEach((item, index) => {
    const itemYScale = item.axis === "right" && hasRightAxis ? rightYScale : yScale;
    const displayPoints = options.sharedXGroup === "metric-time"
      ? lineChartDisplayPoints(id, item, index, valueKey, view.xMin, view.xMax, plotW)
      : item.points;
    const el = svgNode("path", {
      d: linePathData(displayPoints, valueKey, xScale, itemYScale),
      fill: "none",
      stroke: colors[index % colors.length],
      "stroke-width": "2",
    });
    plotGroup.appendChild(el);
    pathElements.push(el);
  });
  drawLegend(
    svg,
    series.map((item) => item.name),
    width,
    colors,
    hasRightAxis ? { x: margin.left + 10, y: 18 } : {},
  );
  let interactionBounds = null;
  if (options.linkTrajectoryHover || options.interactiveX) {
    interactionBounds = {
      chartId: id,
      width,
      height,
      margin,
      xMin: view.xMin,
      xMax: view.xMax,
      fullMinX: view.fullMinX,
      fullMaxX: view.fullMaxX,
      linkTrajectoryHover: options.linkTrajectoryHover,
      interactiveX: options.interactiveX,
      sharedXGroup: options.sharedXGroup,
    };
    bindLineChartInteractions(svg, interactionBounds);
  }
  if (options.sharedXGroup === "metric-time") {
    state.lineChartRenderers[id] = {
      svg,
      width,
      height,
      margin,
      plotW,
      minY,
      maxY,
      rightMinY,
      rightMaxY,
      hasRightAxis,
      series,
      valueKey,
      options,
      all,
      pathElements,
      interactionBounds,
    };
  }
}

function redrawLineChartXOnly(id) {
  const renderer = state.lineChartRenderers[id];
  const view = state.lineChartViews[id];
  if (!renderer || !view) return;
  const xScale = (x) => renderer.margin.left
    + ((x - view.xMin) / Math.max(1, view.xMax - view.xMin)) * renderer.plotW;
  const plotH = renderer.height - renderer.margin.top - renderer.margin.bottom;
  const yScale = (y) => renderer.margin.top + (
    1 - ((y - renderer.minY) / Math.max(1e-12, renderer.maxY - renderer.minY))
  ) * plotH;
  const rightYScale = (y) => renderer.margin.top + (
    1 - ((y - renderer.rightMinY) / Math.max(1e-12, renderer.rightMaxY - renderer.rightMinY))
  ) * plotH;

  renderer.series.forEach((item, index) => {
    const itemYScale = item.axis === "right" && renderer.hasRightAxis ? rightYScale : yScale;
    const displayPoints = lineChartDisplayPoints(
      id,
      item,
      index,
      renderer.valueKey,
      view.xMin,
      view.xMax,
      renderer.plotW,
    );
    renderer.pathElements[index].setAttribute(
      "d",
      linePathData(displayPoints, renderer.valueKey, xScale, itemYScale),
    );
  });
  drawLineTimeAxis(
    renderer.svg,
    renderer.width,
    renderer.height,
    renderer.margin,
    renderer.all,
    view.xMin,
    view.xMax,
    { adaptive: true },
  );
  if (renderer.interactionBounds) {
    renderer.interactionBounds.xMin = view.xMin;
    renderer.interactionBounds.xMax = view.xMax;
    renderer.interactionBounds.fullMinX = view.fullMinX;
    renderer.interactionBounds.fullMaxX = view.fullMaxX;
  }
}

function linePathData(points, valueKey, xScale, yScale) {
  return points.map((point, pointIndex) => {
    const cmd = pointIndex === 0 || point.gapBefore ? "M" : "L";
    return `${cmd}${xScale(point.timestamp_ns).toFixed(2)},${yScale(Number(point[valueKey])).toFixed(2)}`;
  }).join(" ");
}

function lineChartDisplayPoints(id, item, seriesIndex, valueKey, xMin, xMax, plotWidth) {
  const points = item.points || [];
  if (!points.length) return [];
  const firstVisible = lowerBoundTimestamp(points, xMin);
  const afterVisible = upperBoundTimestamp(points, xMax);
  const sliceStart = Math.max(0, firstVisible - 1);
  const sliceEnd = Math.min(points.length, afterVisible + 1);
  const visibleCount = Math.max(0, afterVisible - firstVisible);
  const lodThreshold = Math.max(1, Math.floor(plotWidth * LINE_CHART_LOD_POINTS_PER_PIXEL));
  if (visibleCount <= lodThreshold) {
    return points.slice(sliceStart, sliceEnd);
  }

  const signalKey = item.signal || `${id}:${seriesIndex}`;
  const cacheKey = [
    state.activeRunId || "",
    signalKey,
    points.length,
    xMin,
    xMax,
    Math.round(plotWidth),
  ].join("|");
  const cached = state.lineChartLodCache.get(cacheKey);
  if (cached) {
    state.lineChartLodCache.delete(cacheKey);
    state.lineChartLodCache.set(cacheKey, cached);
    return cached;
  }
  const reduced = peakPreservingLineLod(
    points,
    sliceStart,
    sliceEnd,
    xMin,
    xMax,
    valueKey,
    lodThreshold,
  );
  state.lineChartLodCache.set(cacheKey, reduced);
  while (state.lineChartLodCache.size > MAX_LINE_CHART_LOD_CACHE_ENTRIES) {
    state.lineChartLodCache.delete(state.lineChartLodCache.keys().next().value);
  }
  return reduced;
}

function lowerBoundTimestamp(points, timestampNs) {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (Number(points[middle].timestamp_ns) < timestampNs) low = middle + 1;
    else high = middle;
  }
  return low;
}

function upperBoundTimestamp(points, timestampNs) {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (Number(points[middle].timestamp_ns) <= timestampNs) low = middle + 1;
    else high = middle;
  }
  return low;
}

function peakPreservingLineLod(points, start, end, xMin, xMax, valueKey, pointBudget) {
  const bucketCount = Math.max(1, Math.floor(pointBudget / 4));
  const bucketDuration = Math.max(1, (xMax - xMin) / bucketCount);
  const selected = [];
  let bucket = null;

  const flushBucket = () => {
    if (!bucket) return;
    const indices = [...new Set([
      bucket.firstIndex,
      bucket.minIndex,
      bucket.maxIndex,
      bucket.lastIndex,
    ])].sort((a, b) => a - b);
    indices.forEach((index) => selected.push(points[index]));
    bucket = null;
  };

  for (let index = start; index < end; index += 1) {
    const point = points[index];
    const timestampNs = Number(point.timestamp_ns);
    const value = Number(point[valueKey]);
    const bucketIndex = clamp(
      Math.floor((timestampNs - xMin) / bucketDuration),
      0,
      bucketCount - 1,
    );
    if (bucket && (point.gapBefore || bucket.bucketIndex !== bucketIndex)) {
      flushBucket();
    }
    if (!bucket) {
      bucket = {
        bucketIndex,
        firstIndex: index,
        lastIndex: index,
        minIndex: index,
        maxIndex: index,
        minValue: value,
        maxValue: value,
      };
      continue;
    }
    bucket.lastIndex = index;
    if (Number.isFinite(value) && (!Number.isFinite(bucket.minValue) || value < bucket.minValue)) {
      bucket.minValue = value;
      bucket.minIndex = index;
    }
    if (Number.isFinite(value) && (!Number.isFinite(bucket.maxValue) || value > bucket.maxValue)) {
      bucket.maxValue = value;
      bucket.maxIndex = index;
    }
  }
  flushBucket();
  return selected;
}

function lineChartMargin(options = {}) {
  return {
    top: options.rightYAxisTitle ? 54 : 18,
    right: options.rightYAxisTitle ? 112 : 34,
    bottom: 92,
    left: options.yAxisTitle ? 112 : 86,
  };
}

function drawHistogramChart(id, sortedValues, options = {}) {
  const viewKey = options.viewKey || options.signalKey || "histogram";
  state.histogramData = {
    id,
    sortedValues,
    options,
    signalKey: options.signalKey,
    viewKey,
  };
  const svg = document.getElementById(id);
  const width = svg.clientWidth || 600;
  const height = svg.clientHeight || 320;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = "";
  clearChartWheelHandler(svg);
  const margin = { top: 22, right: 34, bottom: 66, left: 82 };
  const filterMode = options.filterMode || "moving";
  if (!sortedValues.length) {
    const message = filterMode === "closed_loop_active"
      ? "No active data"
      : filterMode === "moving"
        ? "No moving data"
        : "No data";
    drawEmpty(svg, width, height, message);
    setHistogramXMaxInput(null, true);
    return;
  }
  const dataMin = sortedValues[0];
  const dataMax = sortedValues[sortedValues.length - 1];
  const symmetric = dataMin < 0;
  const defaultExtent = symmetric ? Math.max(Math.abs(dataMin), Math.abs(dataMax)) : dataMax;
  const baseMin = symmetric ? -defaultExtent : Math.min(0, dataMin);
  const view = histogramView(viewKey, baseMin, defaultExtent, symmetric);
  let maxValue = Math.max(view.xMax, symmetric ? 1e-12 : baseMin + 1e-12);
  if (!symmetric && Math.abs(maxValue - baseMin) < 1e-12) {
    maxValue += Math.max(1e-6, Math.abs(maxValue) * 0.1);
  }
  const minValue = symmetric ? -maxValue : baseMin;
  setHistogramXMaxInput(maxValue, false);
  const visibleStart = lowerBound(sortedValues, minValue);
  const visibleEnd = upperBound(sortedValues, maxValue);
  if (visibleEnd <= visibleStart) {
    drawHistogramAxes(svg, width, height, margin, minValue, maxValue, 1, options.signalLabel, symmetric);
    drawEmpty(svg, width, height, "No data in range");
    bindHistogramInteractions(svg, {
      width,
      height,
      margin,
      viewKey,
      xMin: minValue,
      dataMax: view.dataMax,
      symmetric,
    });
    return;
  }
  const bins = histogramFrequencyBinsSorted(
    sortedValues,
    minValue,
    maxValue,
    HISTOGRAM_BIN_COUNT,
  );
  const maxFrequency = Math.max(1e-9, ...bins.map((bin) => bin.frequency));
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const plotBottom = height - margin.bottom;
  const xScale = (value) => margin.left + ((value - minValue) / Math.max(1e-12, maxValue - minValue)) * plotW;
  const yScale = (frequency) => margin.top + (1 - frequency / maxFrequency) * plotH;

  drawHistogramAxes(svg, width, height, margin, minValue, maxValue, maxFrequency, options.signalLabel, symmetric);
  bins.forEach((bin) => {
    const x = xScale(bin.x0);
    const nextX = xScale(bin.x1);
    const y = yScale(bin.frequency);
    svg.appendChild(svgNode("rect", {
      class: "histogram-bar",
      x: (x + 1).toFixed(2),
      y: y.toFixed(2),
      width: Math.max(1, nextX - x - 2).toFixed(2),
      height: Math.max(0, plotBottom - y).toFixed(2),
    }));
  });
  bindHistogramInteractions(svg, {
    width,
    height,
    margin,
    viewKey,
    xMin: minValue,
    dataMax: view.dataMax,
    symmetric,
  });
}

function drawCompareHistogramChart(id, runs, options = {}) {
  const signalKey = options.signalKey || "compare-histogram";
  const svg = document.getElementById(id);
  const width = svg.clientWidth || 600;
  const height = svg.clientHeight || 340;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = "";
  clearChartWheelHandler(svg);
  const margin = { top: 24, right: 54, bottom: 72, left: 54 };
  if (runs.length < 2) {
    drawEmpty(svg, width, height, options.emptyMessage || "Select two runs");
    setCompareHistogramXMaxInput(null, true);
    return;
  }
  const preparedRuns = runs.slice(0, 2).map((run) => ({
    ...run,
    sortedValues: run.sortedValues || metricValuesWhileMoving(run.metricSeries, run.speedSeries)
      .filter((value) => value >= 0)
      .sort((a, b) => a - b),
  }));
  state.compareHistogramData = { id, runs: preparedRuns, options, signalKey };
  if (preparedRuns.every((run) => !run.sortedValues.length)) {
    drawEmpty(svg, width, height, "No moving data");
    setCompareHistogramXMaxInput(null, true);
    return;
  }
  const dataMax = Math.max(
    1e-12,
    ...preparedRuns.map((run) => run.sortedValues[run.sortedValues.length - 1] || 0),
  );
  const view = compareHistogramView(signalKey, dataMax);
  const maxValue = Math.max(view.xMax, 1e-12);
  setCompareHistogramXMaxInput(maxValue, false);

  const histograms = preparedRuns.map((run) => ({
    ...run,
    bins: histogramFrequencyBinsSorted(
      run.sortedValues,
      0,
      maxValue,
      HISTOGRAM_BIN_COUNT,
    ),
  }));
  const maxFrequency = Math.max(1e-9, ...histograms.flatMap((run) => run.bins.map((bin) => bin.frequency)));
  const plotBottom = height - margin.bottom;
  const plotLeft = margin.left;
  const plotRight = width - margin.right;
  const centerX = (plotLeft + plotRight) / 2;
  const sideWidth = Math.min(centerX - plotLeft, plotRight - centerX);
  const xLeft = (value) => centerX - (value / maxValue) * sideWidth;
  const xRight = (value) => centerX + (value / maxValue) * sideWidth;
  const yScale = (frequency) => margin.top + (1 - frequency / maxFrequency) * (plotBottom - margin.top);

  drawCompareHistogramAxes(svg, width, height, margin, maxValue, maxFrequency, options.signalLabel);
  histograms.forEach((run, runIndex) => {
    run.bins.forEach((bin) => {
      const y = yScale(bin.frequency);
      const attrs = runIndex === 0
        ? {
            class: "compare-histogram-bar-left",
            x: (xLeft(bin.x1) + 1).toFixed(2),
            width: Math.max(1, xLeft(bin.x0) - xLeft(bin.x1) - 2).toFixed(2),
          }
        : {
            class: "compare-histogram-bar-right",
            x: (xRight(bin.x0) + 1).toFixed(2),
            width: Math.max(1, xRight(bin.x1) - xRight(bin.x0) - 2).toFixed(2),
          };
      svg.appendChild(svgNode("rect", {
        ...attrs,
        y: y.toFixed(2),
        height: Math.max(0, plotBottom - y).toFixed(2),
      }));
    });
  });
  drawLegend(svg, histograms.map((run) => run.name), width, colors);
  bindCompareHistogramInteractions(svg, {
    width,
    height,
    margin,
    signalKey,
    dataMax,
  });
}

function drawClosedLoopCompareHistogramChart(id, runs, options = {}) {
  const signalKey = options.key || options.signalKey || "closed-loop-lateral-error";
  const svg = document.getElementById(id);
  const width = svg.clientWidth || 600;
  const height = svg.clientHeight || 340;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = "";
  clearChartWheelHandler(svg);
  const margin = { top: 24, right: 54, bottom: 72, left: 54 };
  if (runs.length < 2) {
    delete state.closedCompareHistogramData[signalKey];
    drawEmpty(svg, width, height, options.emptyMessage || "Select at least two runs");
    setClosedCompareHistogramXMaxInput(options.inputId, null, true);
    return;
  }
  const preparedRuns = runs.slice(0, 4).map((run) => ({
    ...run,
    sortedValues: numericValues(run.sortedValues),
  }));
  state.closedCompareHistogramData[signalKey] = {
    id,
    runs: preparedRuns,
    options: { ...options, mode: "closed_loop" },
    signalKey,
  };
  if (preparedRuns.every((run) => !run.sortedValues.length)) {
    drawEmpty(svg, width, height, "No active data");
    setClosedCompareHistogramXMaxInput(options.inputId, null, true);
    return;
  }
  const dataMax = Math.max(
    1e-12,
    ...preparedRuns.flatMap((run) => [
      Math.abs(run.sortedValues[0] || 0),
      Math.abs(run.sortedValues[run.sortedValues.length - 1] || 0),
    ]),
  );
  const view = compareHistogramView(signalKey, dataMax);
  const maxValue = Math.max(view.xMax, 1e-12);
  setClosedCompareHistogramXMaxInput(options.inputId, maxValue, false);

  const histograms = preparedRuns.map((run) => ({
    ...run,
    bins: histogramFrequencyBinsSorted(run.sortedValues, -maxValue, maxValue, HISTOGRAM_BIN_COUNT),
  }));
  const maxFrequency = Math.max(1e-9, ...histograms.flatMap((run) => run.bins.map((bin) => bin.frequency)));
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const plotBottom = height - margin.bottom;
  const xScale = (value) => margin.left + ((value + maxValue) / (maxValue * 2)) * plotW;
  const yScale = (frequency) => margin.top + (1 - frequency / maxFrequency) * plotH;

  drawHistogramAxes(
    svg,
    width,
    height,
    margin,
    -maxValue,
    maxValue,
    maxFrequency,
    options.signalLabel,
    true,
    true,
  );
  histograms.forEach((run, runIndex) => {
    run.bins.forEach((bin) => {
      const x = xScale(bin.x0);
      const nextX = xScale(bin.x1);
      const y = yScale(bin.frequency);
      svg.appendChild(svgNode("rect", {
        class: "compare-histogram-bar-overlay",
        x: (x + 1).toFixed(2),
        y: y.toFixed(2),
        width: Math.max(1, nextX - x - 2).toFixed(2),
        height: Math.max(0, plotBottom - y).toFixed(2),
        fill: colors[runIndex % colors.length],
        opacity: "0.4",
      }));
    });
  });
  drawLegend(svg, histograms.map((run) => run.name), width, colors);
  bindClosedCompareHistogramInteractions(svg, {
    width,
    height,
    margin,
    signalKey,
    dataMax,
    inputId: options.inputId,
  });
}

function histogramView(signalKey, xMin, dataMax, symmetric) {
  let view = state.histogramViews[signalKey];
  if (!view) {
    view = { xMin, dataMax, xMax: dataMax, symmetric, userSet: false };
    state.histogramViews[signalKey] = view;
  }
  if (view.symmetric !== symmetric) {
    view.symmetric = symmetric;
    view.userSet = false;
  }
  view.xMin = xMin;
  view.dataMax = dataMax;
  if (!view.userSet) {
    view.xMax = dataMax;
  }
  if (!Number.isFinite(view.xMax) || (symmetric ? view.xMax <= 0 : view.xMax <= xMin)) {
    view.xMax = symmetric ? Math.max(dataMax, 1e-12) : Math.max(dataMax, xMin + 1e-12);
  }
  return view;
}

function compareHistogramView(signalKey, dataMax) {
  let view = state.compareHistogramViews[signalKey];
  if (!view) {
    view = { dataMax, xMax: dataMax, userSet: false };
    state.compareHistogramViews[signalKey] = view;
  }
  view.dataMax = dataMax;
  if (!view.userSet) {
    view.xMax = dataMax;
  }
  if (!Number.isFinite(view.xMax) || view.xMax <= 0) {
    view.xMax = Math.max(dataMax, 1e-12);
  }
  return view;
}

function setHistogramXMaxInput(value, disabled) {
  const input = document.getElementById("histogram-xmax-input");
  if (!input) return;
  input.disabled = disabled;
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    input.value = "";
    return;
  }
  input.value = formatChartInputNumber(value);
}

function setCompareHistogramXMaxInput(value, disabled) {
  const input = document.getElementById("compare-histogram-xmax-input");
  if (!input) return;
  input.disabled = disabled;
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    input.value = "";
    return;
  }
  input.value = formatChartInputNumber(value);
}

function setClosedCompareHistogramXMaxInput(inputId, value, disabled) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.disabled = disabled;
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    input.value = "";
    return;
  }
  input.value = formatChartInputNumber(value);
}

function clearClosedCompareHistogramCharts() {
  closedCompareHistogramConfigs().forEach((config) => {
    cancelClosedCompareHistogramAnimationFrame(config.key);
    delete state.closedCompareHistogramData[config.key];
    clearChart(config.chartId);
    setClosedCompareHistogramXMaxInput(config.inputId, null, true);
  });
}

function bindHistogramInteractions(svg, bounds) {
  const plotBottom = bounds.height - bounds.margin.bottom;
  const plotWidth = bounds.width - bounds.margin.left - bounds.margin.right;
  const plotHeight = plotBottom - bounds.margin.top;
  const hitbox = svgNode("rect", {
    class: "plot-hitbox histogram-hitbox",
    x: bounds.margin.left,
    y: bounds.margin.top,
    width: plotWidth,
    height: plotHeight,
  });
  svg.appendChild(hitbox);
  setChartWheelHandler(svg, (event) => {
    const view = state.histogramViews[bounds.viewKey];
    if (!view) return;
    const delta = wheelZoomDelta(event);
    const dataRange = bounds.symmetric
      ? Math.max(1e-12, bounds.dataMax)
      : Math.max(1e-12, bounds.dataMax - bounds.xMin);
    const currentRange = bounds.symmetric
      ? Math.max(1e-12, view.xMax)
      : Math.max(1e-12, view.xMax - bounds.xMin);
    const nextRange = clamp(currentRange * Math.exp(delta * 0.0015), dataRange / 100, dataRange * 10);
    view.xMax = bounds.symmetric ? nextRange : bounds.xMin + nextRange;
    view.userSet = true;
    scheduleHistogramRedraw();
  });
  hitbox.addEventListener("dblclick", (event) => {
    event.preventDefault();
    const view = state.histogramViews[bounds.viewKey];
    if (!view) return;
    view.userSet = false;
    view.xMax = view.dataMax;
    redrawStoredHistogram();
  });
}

function bindCompareHistogramInteractions(svg, bounds) {
  const plotBottom = bounds.height - bounds.margin.bottom;
  const plotWidth = bounds.width - bounds.margin.left - bounds.margin.right;
  const plotHeight = plotBottom - bounds.margin.top;
  const hitbox = svgNode("rect", {
    class: "plot-hitbox histogram-hitbox",
    x: bounds.margin.left,
    y: bounds.margin.top,
    width: plotWidth,
    height: plotHeight,
  });
  svg.appendChild(hitbox);
  setChartWheelHandler(svg, (event) => {
    const view = state.compareHistogramViews[bounds.signalKey];
    if (!view) return;
    const delta = wheelZoomDelta(event);
    const dataRange = Math.max(1e-12, bounds.dataMax);
    const currentRange = Math.max(1e-12, view.xMax);
    const nextRange = clamp(currentRange * Math.exp(delta * 0.0015), dataRange / 100, dataRange * 10);
    view.xMax = nextRange;
    view.userSet = true;
    scheduleCompareHistogramRedraw();
  });
  hitbox.addEventListener("dblclick", (event) => {
    event.preventDefault();
    const view = state.compareHistogramViews[bounds.signalKey];
    if (!view) return;
    view.userSet = false;
    view.xMax = view.dataMax;
    redrawStoredCompareHistogram();
  });
}

function bindClosedCompareHistogramInteractions(svg, bounds) {
  const plotBottom = bounds.height - bounds.margin.bottom;
  const plotWidth = bounds.width - bounds.margin.left - bounds.margin.right;
  const plotHeight = plotBottom - bounds.margin.top;
  const hitbox = svgNode("rect", {
    class: "plot-hitbox histogram-hitbox",
    x: bounds.margin.left,
    y: bounds.margin.top,
    width: plotWidth,
    height: plotHeight,
  });
  svg.appendChild(hitbox);
  setChartWheelHandler(svg, (event) => {
    const view = state.compareHistogramViews[bounds.signalKey];
    if (!view) return;
    const delta = wheelZoomDelta(event);
    const dataRange = Math.max(1e-12, bounds.dataMax);
    const currentRange = Math.max(1e-12, view.xMax);
    view.xMax = clamp(currentRange * Math.exp(delta * 0.0015), dataRange / 100, dataRange * 10);
    view.userSet = true;
    scheduleClosedCompareHistogramRedraw(bounds.signalKey);
  });
  hitbox.addEventListener("dblclick", (event) => {
    event.preventDefault();
    const view = state.compareHistogramViews[bounds.signalKey];
    if (!view) return;
    view.userSet = false;
    view.xMax = view.dataMax;
    redrawClosedCompareHistogram(bounds.signalKey);
  });
}

function metricValuesWhileMoving(metricSeries, speedSeries) {
  const values = [];
  let speedIndex = 0;
  for (const point of metricSeries) {
    while (
      speedIndex < speedSeries.length - 1 &&
      Math.abs(speedSeries[speedIndex + 1].timestamp_ns - point.timestamp_ns) <=
        Math.abs(speedSeries[speedIndex].timestamp_ns - point.timestamp_ns)
    ) {
      speedIndex += 1;
    }
    const speed = Number(speedSeries[speedIndex]?.value);
    const value = Number(point.value);
    if (Number.isFinite(speed) && speed > MOVING_SPEED_EPS && Number.isFinite(value)) {
      values.push(value);
    }
  }
  return values;
}

function metricValuesForHistogram(metricSeries, validitySeries, filterMode) {
  if (filterMode === "none") {
    return metricSeries.map((point) => Number(point.value)).filter(Number.isFinite);
  }
  if (filterMode === "closed_loop_active") {
    return gateSeriesByPolicyActivation(metricSeries, validitySeries)
      .map((point) => Number(point.value))
      .filter(Number.isFinite);
  }
  return metricValuesWhileMoving(metricSeries, validitySeries);
}

function numericValues(values) {
  return (values || [])
    .map((value) => Number(value))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
}

function gateSeriesByPolicyActivation(points, enableSeries) {
  if (!points.length || !enableSeries.length) return [];
  const gated = [];
  let enableIndex = 0;
  let previousPointWasActive = false;
  for (const point of points) {
    while (
      enableIndex < enableSeries.length - 1 &&
      enableSeries[enableIndex + 1].timestamp_ns <= point.timestamp_ns
    ) {
      enableIndex += 1;
    }
    const enablePoint = enableSeries[enableIndex];
    const age = point.timestamp_ns - Number(enablePoint?.timestamp_ns);
    const active = Number(enablePoint?.value) > 0.5 && age >= 0 && age <= ACTIVATION_MAX_AGE_NS;
    if (active) {
      gated.push({ ...point, gapBefore: !previousPointWasActive });
    }
    previousPointWasActive = active;
  }
  return gated;
}

function histogramFrequencyBinsSorted(sortedValues, minValue, maxValue, binCount) {
  const bins = Array.from({ length: binCount }, (_, index) => ({
    x0: minValue + ((maxValue - minValue) * index) / binCount,
    x1: minValue + ((maxValue - minValue) * (index + 1)) / binCount,
    count: 0,
    frequency: 0,
  }));
  const visibleStart = lowerBound(sortedValues, minValue);
  const visibleEnd = upperBound(sortedValues, maxValue);
  const visibleCount = visibleEnd - visibleStart;
  if (visibleCount > 0) {
    bins.forEach((bin) => {
      const start = lowerBound(sortedValues, bin.x0);
      const end = bin === bins[bins.length - 1]
        ? upperBound(sortedValues, bin.x1)
        : lowerBound(sortedValues, bin.x1);
      bin.count = Math.max(0, end - start);
      bin.frequency = bin.count / visibleCount;
    });
  }
  return bins;
}

function lowerBound(sortedValues, target) {
  let low = 0;
  let high = sortedValues.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (sortedValues[middle] < target) low = middle + 1;
    else high = middle;
  }
  return low;
}

function upperBound(sortedValues, target) {
  let low = 0;
  let high = sortedValues.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (sortedValues[middle] <= target) low = middle + 1;
    else high = middle;
  }
  return low;
}

function drawHistogramAxes(
  svg,
  width,
  height,
  margin,
  minValue,
  maxValue,
  maxFrequency,
  xAxisTitle,
  symmetric = false,
  significantXLabels = false,
) {
  const plotBottom = height - margin.bottom;
  const plotRight = width - margin.right;
  svg.appendChild(svgNode("line", { x1: margin.left, y1: margin.top, x2: margin.left, y2: plotBottom, stroke: "#aab4c2" }));
  svg.appendChild(svgNode("line", { x1: margin.left, y1: plotBottom, x2: plotRight, y2: plotBottom, stroke: "#aab4c2" }));
  const yTitleY = margin.top + (plotBottom - margin.top) / 2;
  const yTitle = svgText(20, yTitleY, "frequency", "axis-title");
  yTitle.setAttribute("text-anchor", "middle");
  yTitle.setAttribute("transform", `rotate(-90 20 ${yTitleY})`);
  svg.appendChild(yTitle);
  if (xAxisTitle) {
    const xTitle = svgText(margin.left + (plotRight - margin.left) / 2, height - 16, xAxisTitle, "axis-title");
    xTitle.setAttribute("text-anchor", "middle");
    svg.appendChild(xTitle);
  }
  for (let i = 0; i <= 4; i += 1) {
    const y = margin.top + ((4 - i) / 4) * (plotBottom - margin.top);
    const frequency = (maxFrequency * i) / 4;
    svg.appendChild(svgNode("line", { x1: margin.left, y1: y, x2: plotRight, y2: y, stroke: "#edf0f4" }));
    const label = svgText(margin.left - 12, y + 4, formatFrequency(frequency), "axis-label");
    label.setAttribute("text-anchor", "end");
    svg.appendChild(label);
  }
  if (symmetric) {
    const centerX = margin.left + (plotRight - margin.left) / 2;
    svg.appendChild(svgNode("line", {
      x1: centerX,
      y1: margin.top,
      x2: centerX,
      y2: plotBottom,
      stroke: "#8492a6",
      "stroke-width": "1.3",
    }));
  }
  const tickCount = symmetric ? 6 : 5;
  for (let i = 0; i <= tickCount; i += 1) {
    const x = margin.left + (i / tickCount) * (plotRight - margin.left);
    const value = minValue + ((maxValue - minValue) * i) / tickCount;
    const labelText = symmetric && i === tickCount / 2
      ? "0.0"
      : significantXLabels ? formatSignificantNumber(value, 3) : formatNumber(value);
    const label = svgText(x, plotBottom + 26, labelText, "axis-label");
    label.setAttribute("text-anchor", i === 0 ? "start" : i === tickCount ? "end" : "middle");
    svg.appendChild(label);
  }
}

function drawCompareHistogramAxes(svg, width, height, margin, maxValue, maxFrequency, xAxisTitle) {
  const plotBottom = height - margin.bottom;
  const plotLeft = margin.left;
  const plotRight = width - margin.right;
  const centerX = (plotLeft + plotRight) / 2;
  const sideWidth = Math.min(centerX - plotLeft, plotRight - centerX);
  svg.appendChild(svgNode("line", { x1: plotLeft, y1: plotBottom, x2: plotRight, y2: plotBottom, stroke: "#aab4c2" }));
  svg.appendChild(svgNode("line", { x1: centerX, y1: margin.top, x2: centerX, y2: plotBottom, stroke: "#8492a6", "stroke-width": "1.3" }));
  const yTitleY = margin.top + (plotBottom - margin.top) / 2;
  const yTitle = svgText(20, yTitleY, "frequency", "axis-title");
  yTitle.setAttribute("text-anchor", "middle");
  yTitle.setAttribute("transform", `rotate(-90 20 ${yTitleY})`);
  svg.appendChild(yTitle);
  if (xAxisTitle) {
    const xTitle = svgText(centerX, height - 16, xAxisTitle, "axis-title");
    xTitle.setAttribute("text-anchor", "middle");
    svg.appendChild(xTitle);
  }
  for (let i = 0; i <= 4; i += 1) {
    const y = margin.top + ((4 - i) / 4) * (plotBottom - margin.top);
    const frequency = (maxFrequency * i) / 4;
    svg.appendChild(svgNode("line", { x1: plotLeft, y1: y, x2: plotRight, y2: y, stroke: "#edf0f4" }));
    const label = svgText(centerX - 10, y + 4, formatFrequency(frequency), "axis-label");
    label.setAttribute("text-anchor", "end");
    svg.appendChild(label);
  }
  const zeroLabel = svgText(centerX, plotBottom + 26, "0", "axis-label");
  zeroLabel.setAttribute("text-anchor", "middle");
  svg.appendChild(zeroLabel);
  for (let i = 1; i <= 4; i += 1) {
    const value = (maxValue * i) / 4;
    const leftX = centerX - (sideWidth * i) / 4;
    const rightX = centerX + (sideWidth * i) / 4;
    svg.appendChild(svgNode("line", { x1: leftX, y1: plotBottom, x2: leftX, y2: plotBottom + 5, stroke: "#aab4c2" }));
    svg.appendChild(svgNode("line", { x1: rightX, y1: plotBottom, x2: rightX, y2: plotBottom + 5, stroke: "#aab4c2" }));
    const leftLabel = svgText(leftX, plotBottom + 26, formatSignificantNumber(value, 3), "axis-label");
    leftLabel.setAttribute("text-anchor", i === 4 ? "start" : "middle");
    svg.appendChild(leftLabel);
    const rightLabel = svgText(rightX, plotBottom + 26, formatSignificantNumber(value, 3), "axis-label");
    rightLabel.setAttribute("text-anchor", i === 4 ? "end" : "middle");
    svg.appendChild(rightLabel);
  }
}

function updateMetricTimeCursors(timestampNs) {
  metricChartConfigs.forEach((config) => {
    const svg = document.getElementById(config.id);
    const cursor = svg?.querySelector(".time-hover-line");
    const view = state.lineChartViews[config.id];
    const chartData = state.lineChartData[config.id];
    if (!svg || !cursor || !view || !chartData) return;
    if (timestampNs < view.xMin || timestampNs > view.xMax) {
      cursor.style.display = "none";
      return;
    }
    const width = svgViewBoxSize(svg).width || svg.clientWidth || 600;
    const margin = lineChartMargin(chartData.options || {});
    const plotW = width - margin.left - margin.right;
    const x = margin.left + ((timestampNs - view.xMin) / Math.max(1, view.xMax - view.xMin)) * plotW;
    cursor.setAttribute("x1", x);
    cursor.setAttribute("x2", x);
    cursor.style.display = "block";
  });
}

function hideMetricTimeCursors() {
  metricChartConfigs.forEach((config) => {
    const cursor = document.getElementById(config.id)?.querySelector(".time-hover-line");
    if (cursor) cursor.style.display = "none";
  });
}

function bindLineChartInteractions(svg, bounds) {
  const plotBottom = bounds.height - bounds.margin.bottom;
  const plotHeight = plotBottom - bounds.margin.top;
  const plotWidth = bounds.width - bounds.margin.left - bounds.margin.right;
  const cursor = svgNode("line", {
    class: "time-hover-line",
    x1: bounds.margin.left,
    y1: bounds.margin.top,
    x2: bounds.margin.left,
    y2: plotBottom,
  });
  cursor.style.display = "none";
  svg.appendChild(cursor);

  const hitbox = svgNode("rect", {
    class: bounds.interactiveX ? "plot-hitbox line-chart-hitbox" : "plot-hitbox",
    x: bounds.margin.left,
    y: bounds.margin.top,
    width: plotWidth,
    height: plotHeight,
  });
  svg.appendChild(hitbox);

  let drag = null;

  const timestampFromEvent = (event) => {
    const rect = svg.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * bounds.width;
    const x = Math.max(bounds.margin.left, Math.min(bounds.width - bounds.margin.right, svgX));
    const view = state.lineChartViews[bounds.chartId];
    const xMin = view?.xMin ?? bounds.xMin;
    const xMax = view?.xMax ?? bounds.xMax;
    const timestampNs = xMin + ((x - bounds.margin.left) / Math.max(1, plotWidth)) * (xMax - xMin);
    return { x, timestampNs };
  };

  hitbox.addEventListener("mousemove", (event) => {
    const { x, timestampNs } = timestampFromEvent(event);
    if (bounds.sharedXGroup === "metric-time") {
      state.metricTimeHoverNs = timestampNs;
      updateMetricTimeCursors(timestampNs);
    } else {
      cursor.setAttribute("x1", x);
      cursor.setAttribute("x2", x);
      cursor.style.display = "block";
    }
    if (bounds.linkTrajectoryHover) updateTrajectoryHover(timestampNs);
  });

  hitbox.addEventListener("mouseleave", () => {
    if (drag) return;
    if (bounds.sharedXGroup === "metric-time") {
      state.metricTimeHoverNs = null;
      hideMetricTimeCursors();
    } else {
      cursor.style.display = "none";
    }
    if (bounds.linkTrajectoryHover) clearTrajectoryHover();
  });

  if (!bounds.interactiveX) return;

  setChartWheelHandler(svg, (event) => {
    const view = state.lineChartViews[bounds.chartId];
    if (!view) return;
    const delta = wheelZoomDelta(event);
    const { timestampNs } = timestampFromEvent(event);
    const range = view.xMax - view.xMin;
    const nextRange = clampLineChartRange(range * Math.exp(delta * 0.0015), view.fullMinX, view.fullMaxX);
    const ratio = (timestampNs - view.xMin) / Math.max(1, range);
    setLineChartXDomain(bounds.chartId, timestampNs - nextRange * ratio, timestampNs + nextRange * (1 - ratio));
    redrawLineChartXGroup(bounds.chartId);
  });

  hitbox.addEventListener("dblclick", (event) => {
    event.preventDefault();
    const { timestampNs } = timestampFromEvent(event);
    zoomLineChartAtTimestamp(bounds.chartId, timestampNs);
    redrawLineChartXGroup(bounds.chartId);
    if (bounds.linkTrajectoryHover) {
      focusTrajectoryAtTimestamp(timestampNs);
    }
  });

  hitbox.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const view = state.lineChartViews[bounds.chartId];
    if (!view) return;
    event.preventDefault();
    const start = svgPointFromEvent(svg, event, bounds.width, bounds.height);
    drag = {
      pointerId: event.pointerId,
      startX: start.x,
      xMin: view.xMin,
      xMax: view.xMax,
    };
    svg.classList.add("is-panning");
    hitbox.setPointerCapture(event.pointerId);

    const onMove = (moveEvent) => {
      if (!drag || moveEvent.pointerId !== drag.pointerId) return;
      moveEvent.preventDefault();
      const point = svgPointFromEvent(svg, moveEvent, bounds.width, bounds.height);
      const dx = point.x - drag.startX;
      const range = drag.xMax - drag.xMin;
      const deltaNs = -(dx / Math.max(1, plotWidth)) * range;
      setLineChartXDomain(bounds.chartId, drag.xMin + deltaNs, drag.xMax + deltaNs);
      redrawLineChartXGroup(bounds.chartId);
    };

    const onUp = (upEvent) => {
      if (!drag || upEvent.pointerId !== drag.pointerId) return;
      drag = null;
      svg.classList.remove("is-panning");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  });
}

function drawTrajectory(id, points, options = {}) {
  const svg = document.getElementById(id);
  const width = svg.clientWidth || 600;
  const height = svg.clientHeight || 340;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.innerHTML = "";
  clearChartWheelHandler(svg);
  state.trajectoryPlot = null;
  svg.classList.remove("is-dragging");
  if (!points.length) {
    drawEmpty(svg, width, height, "No trajectory");
    return;
  }
  const margin = 34;
  const mapPoints = points.map((point) => ({
    ...point,
    mapCoord: mapCoordinate(point.lon, point.lat),
  }));
  const originMercator = lonLatToMercator(mapPoints[0].mapCoord.lon, mapPoints[0].mapCoord.lat);
  const metricValues = alignMetricValues(points, options.colorSeries || []);
  const localPoints = mapPoints.map((point, index) => ({
    ...point,
    ...localMercator(point.mapCoord.lon, point.mapCoord.lat, originMercator),
    metricValue: metricValues[index],
  }));
  const xs = localPoints.map((point) => point.x);
  const ys = localPoints.map((point) => point.y);
  const rawMinX = Math.min(...xs);
  const rawMaxX = Math.max(...xs);
  const rawMinY = Math.min(...ys);
  const rawMaxY = Math.max(...ys);
  const rawDataW = Math.max(1, rawMaxX - rawMinX);
  const rawDataH = Math.max(1, rawMaxY - rawMinY);
  const minX = rawMinX - rawDataW * TRAJECTORY_VIEW_PADDING_RATIO;
  const maxX = rawMaxX + rawDataW * TRAJECTORY_VIEW_PADDING_RATIO;
  const minY = rawMinY - rawDataH * TRAJECTORY_VIEW_PADDING_RATIO;
  const maxY = rawMaxY + rawDataH * TRAJECTORY_VIEW_PADDING_RATIO;
  const dataW = Math.max(1e-9, maxX - minX);
  const dataH = Math.max(1e-9, maxY - minY);
  const plotW = width - margin * 2;
  const plotH = height - margin * 2;
  const scale = Math.min(plotW / dataW, plotH / dataH);
  const offsetX = margin + (plotW - dataW * scale) / 2;
  const offsetY = margin + (plotH - dataH * scale) / 2;
  const xScale = (x) => offsetX + (x - minX) * scale;
  const yScale = (y) => height - offsetY - (y - minY) * scale;
  const clipId = `${id}-clip`;
  const defs = svgNode("defs", {});
  const clipPath = svgNode("clipPath", { id: clipId });
  clipPath.appendChild(svgNode("rect", { x: 0, y: 0, width, height }));
  defs.appendChild(clipPath);
  svg.appendChild(defs);

  const worldGroup = svgNode("g", { "clip-path": `url(#${clipId})` });
  svg.appendChild(worldGroup);
  const mapTileGroup = svgNode("g", { class: "map-tile-layer" });
  worldGroup.appendChild(mapTileGroup);

  drawGrid(worldGroup, width, height, margin);
  const finiteValues = localPoints
    .map((point) => point.metricValue)
    .filter((value) => Number.isFinite(value));
  if (finiteValues.length) {
    const colorMin = Math.min(...finiteValues);
    const colorMax = Math.max(...finiteValues);
    drawColoredTrajectorySegments(worldGroup, localPoints, xScale, yScale, colorMin, colorMax);
    drawColorLegend(svg, width, height, colorMin, colorMax, options.colorLabel || options.colorSignal || "metric");
  } else {
    const path = localPoints.map((point, index) => {
      const cmd = index === 0 ? "M" : "L";
      return `${cmd}${xScale(point.x).toFixed(2)},${yScale(point.y).toFixed(2)}`;
    }).join(" ");
    worldGroup.appendChild(svgNode("path", {
      d: path,
      fill: "none",
      stroke: "#0f766e",
      "stroke-width": "6",
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "vector-effect": "non-scaling-stroke",
    }));
  }
  drawMapAttribution(svg, height);
  const startMarker = svgNode("circle", {
    cx: xScale(localPoints[0].x),
    cy: yScale(localPoints[0].y),
    r: 4,
    fill: "#1d4ed8",
    class: "trajectory-marker",
  });
  startMarker.dataset.baseR = "4";
  worldGroup.appendChild(startMarker);
  const last = localPoints[localPoints.length - 1];
  const endMarker = svgNode("circle", {
    cx: xScale(last.x),
    cy: yScale(last.y),
    r: 4,
    fill: "#b42318",
    class: "trajectory-marker",
  });
  endMarker.dataset.baseR = "4";
  worldGroup.appendChild(endMarker);
  const hoverDot = svgNode("circle", {
    class: "trajectory-hover-dot",
    cx: xScale(localPoints[0].x),
    cy: yScale(localPoints[0].y),
    r: 7,
  });
  hoverDot.dataset.baseR = "7";
  hoverDot.style.display = "none";
  worldGroup.appendChild(hoverDot);

  const hitbox = svgNode("rect", {
    class: "trajectory-hitbox",
    x: 0,
    y: 0,
    width,
    height,
  });
  svg.appendChild(hitbox);

  state.trajectoryView = normalizeTrajectoryView(state.trajectoryView);
  state.trajectoryPlot = {
    points: localPoints,
    xScale,
    yScale,
    hoverDot,
    worldGroup,
    mapTileGroup,
    mapTileKey: null,
    originMercator,
    screenToLocalX: (screenX) => minX + (screenX - offsetX) / scale,
    screenToLocalY: (screenY) => minY + (height - offsetY - screenY) / scale,
    markers: [startMarker, endMarker, hoverDot],
    view: state.trajectoryView,
    width,
    height,
  };
  applyTrajectoryViewTransform();
  bindTrajectoryPanZoom(svg, hitbox, width, height);
}

function updateTrajectoryHover(timestampNs) {
  const plot = state.trajectoryPlot;
  if (!plot || !plot.points.length) return;
  const point = nearestPointByTimestamp(plot.points, timestampNs);
  plot.hoverDot.setAttribute("cx", plot.xScale(point.x));
  plot.hoverDot.setAttribute("cy", plot.yScale(point.y));
  plot.hoverDot.style.display = "block";
}

function focusTrajectoryAtTimestamp(timestampNs) {
  const plot = state.trajectoryPlot;
  if (!plot || !plot.points.length) return;
  const point = nearestPointByTimestamp(plot.points, timestampNs);
  const nextZoom = TRAJECTORY_FOCUS_ZOOM;
  const px = plot.xScale(point.x);
  const py = plot.yScale(point.y);
  const cx = plot.width / 2;
  const cy = plot.height / 2;
  plot.view.zoom = nextZoom;
  plot.view.panX = -nextZoom * (px - cx);
  plot.view.panY = -nextZoom * (py - cy);
  plot.hoverDot.setAttribute("cx", px);
  plot.hoverDot.setAttribute("cy", py);
  plot.hoverDot.style.display = "block";
  applyTrajectoryViewTransform();
}

function clearTrajectoryHover() {
  const plot = state.trajectoryPlot;
  if (plot?.hoverDot) {
    plot.hoverDot.style.display = "none";
  }
}

function nearestPointByTimestamp(points, timestampNs) {
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (points[mid].timestamp_ns < timestampNs) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo === 0) return points[0];
  const current = points[lo];
  const previous = points[lo - 1];
  return Math.abs(current.timestamp_ns - timestampNs) < Math.abs(previous.timestamp_ns - timestampNs)
    ? current
    : previous;
}

function bindTrajectoryPanZoom(svg, hitbox, width, height) {
  let drag = null;

  setChartWheelHandler(svg, (event) => {
    const plot = state.trajectoryPlot;
    if (!plot) return;
    const delta = wheelZoomDelta(event);
    const before = plot.view;
    const cursor = svgPointFromEvent(svg, event, width, height);
    const nextZoom = clamp(before.zoom * Math.exp(-delta * 0.0015), 0.35, 60);
    const zoomRatio = nextZoom / before.zoom;
    before.panX = cursor.x - width / 2 - zoomRatio * (cursor.x - width / 2 - before.panX);
    before.panY = cursor.y - height / 2 - zoomRatio * (cursor.y - height / 2 - before.panY);
    before.zoom = nextZoom;
    applyTrajectoryViewTransform();
  });

  hitbox.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const plot = state.trajectoryPlot;
    if (!plot) return;
    event.preventDefault();
    const point = svgPointFromEvent(svg, event, width, height);
    drag = {
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      panX: plot.view.panX,
      panY: plot.view.panY,
    };
    hitbox.setPointerCapture(event.pointerId);
    svg.classList.add("is-dragging");
  });

  hitbox.addEventListener("pointermove", (event) => {
    const plot = state.trajectoryPlot;
    if (!plot || !drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const point = svgPointFromEvent(svg, event, width, height);
    plot.view.panX = drag.panX + point.x - drag.startX;
    plot.view.panY = drag.panY + point.y - drag.startY;
    applyTrajectoryViewTransform();
  });

  const stopDrag = (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    svg.classList.remove("is-dragging");
  };
  hitbox.addEventListener("pointerup", stopDrag);
  hitbox.addEventListener("pointercancel", stopDrag);

  hitbox.addEventListener("dblclick", (event) => {
    event.preventDefault();
    state.trajectoryView = defaultTrajectoryView();
    if (state.trajectoryPlot) {
      state.trajectoryPlot.view = state.trajectoryView;
    }
    applyTrajectoryViewTransform();
  });
}

function applyTrajectoryViewTransform() {
  const plot = state.trajectoryPlot;
  if (!plot) return;
  const view = normalizeTrajectoryView(plot.view);
  plot.view = view;
  state.trajectoryView = view;
  const cx = plot.width / 2;
  const cy = plot.height / 2;
  plot.worldGroup.setAttribute(
    "transform",
    `translate(${(cx + view.panX).toFixed(3)} ${(cy + view.panY).toFixed(3)}) scale(${view.zoom.toFixed(6)}) translate(${-cx} ${-cy})`,
  );
  plot.markers.forEach((marker) => {
    const baseR = Number(marker.dataset.baseR || marker.getAttribute("r"));
    marker.setAttribute("r", (baseR / view.zoom).toFixed(3));
  });
  updateTrajectoryMapTiles();
}

function svgPointFromEvent(svg, event, width, height) {
  const rect = svg.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * width,
    y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * height,
  };
}

function defaultTrajectoryView() {
  return { zoom: 1, panX: 0, panY: 0 };
}

function normalizeTrajectoryView(view) {
  return {
    zoom: clamp(Number(view?.zoom) || 1, 0.35, 60),
    panX: Number(view?.panX) || 0,
    panY: Number(view?.panY) || 0,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function unique(items) {
  return [...new Set(items)];
}

function mapCoordinate(lon, lat) {
  return gcj02ToWgs84(lon, lat);
}

function lonLatToMercator(lon, lat) {
  const clampedLat = clamp(lat, -85.05112878, 85.05112878);
  const x = (lon * WEB_MERCATOR_LIMIT) / 180;
  const latRad = (clampedLat * Math.PI) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + latRad / 2)) * (WEB_MERCATOR_LIMIT / Math.PI);
  return { x, y };
}

function localMercator(lon, lat, originMercator) {
  const point = lonLatToMercator(lon, lat);
  return {
    x: point.x - originMercator.x,
    y: point.y - originMercator.y,
  };
}

function wgs84ToGcj02(lon, lat) {
  if (outsideChina(lon, lat)) return { lon, lat };
  const dLat = transformGcjLat(lon - 105.0, lat - 35.0);
  const dLon = transformGcjLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - GCJ_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  const adjustedLat = (dLat * 180.0) / (((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic)) * Math.PI);
  const adjustedLon = (dLon * 180.0) / ((GCJ_A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { lon: lon + adjustedLon, lat: lat + adjustedLat };
}

function gcj02ToWgs84(lon, lat) {
  if (outsideChina(lon, lat)) return { lon, lat };
  let wgsLon = lon;
  let wgsLat = lat;
  for (let i = 0; i < 3; i += 1) {
    const gcj = wgs84ToGcj02(wgsLon, wgsLat);
    wgsLon -= gcj.lon - lon;
    wgsLat -= gcj.lat - lat;
  }
  return { lon: wgsLon, lat: wgsLat };
}

function outsideChina(lon, lat) {
  return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformGcjLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformGcjLon(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function updateTrajectoryMapTiles() {
  const plot = state.trajectoryPlot;
  if (!plot?.mapTileGroup) return;
  const visibleBounds = trajectoryVisibleMercatorBounds(plot);
  const paddedBounds = padMercatorBounds(visibleBounds, MAP_TILE_PREFETCH_PADDING_RATIO);
  const zoom = chooseTileZoom(visibleBounds, plot.width, plot.height);
  const range = tileRange(paddedBounds, zoom);
  if (!range) {
    plot.mapTileGroup.replaceChildren();
    plot.mapTileKey = null;
    return;
  }
  const key = `${zoom}:${range.minX}:${range.maxX}:${range.minY}:${range.maxY}`;
  if (plot.mapTileKey === key) return;
  plot.mapTileKey = key;
  plot.mapTileGroup.replaceChildren();
  for (let x = range.minX; x <= range.maxX; x += 1) {
    for (let y = range.minY; y <= range.maxY; y += 1) {
      const tileBounds = tileMercatorBounds(x, y, zoom);
      const localLeft = tileBounds.left - plot.originMercator.x;
      const localRight = tileBounds.right - plot.originMercator.x;
      const localTop = tileBounds.top - plot.originMercator.y;
      const localBottom = tileBounds.bottom - plot.originMercator.y;
      const screenX = plot.xScale(localLeft);
      const screenY = plot.yScale(localTop);
      const screenW = plot.xScale(localRight) - screenX;
      const screenH = plot.yScale(localBottom) - screenY;
      plot.mapTileGroup.appendChild(svgNode("image", {
        class: "map-tile",
        href: tileUrl(x, y, zoom),
        x: screenX.toFixed(2),
        y: screenY.toFixed(2),
        width: screenW.toFixed(2),
        height: screenH.toFixed(2),
        preserveAspectRatio: "none",
      }));
    }
  }
}

function trajectoryVisibleMercatorBounds(plot) {
  const view = normalizeTrajectoryView(plot.view);
  const cx = plot.width / 2;
  const cy = plot.height / 2;
  const screenCorners = [
    [0, 0],
    [plot.width, 0],
    [plot.width, plot.height],
    [0, plot.height],
  ];
  const localPoints = screenCorners.map(([screenX, screenY]) => {
    const baseX = (screenX - cx - view.panX) / view.zoom + cx;
    const baseY = (screenY - cy - view.panY) / view.zoom + cy;
    return {
      x: plot.screenToLocalX(baseX),
      y: plot.screenToLocalY(baseY),
    };
  });
  const xs = localPoints.map((point) => point.x);
  const ys = localPoints.map((point) => point.y);
  return {
    minX: plot.originMercator.x + Math.min(...xs),
    maxX: plot.originMercator.x + Math.max(...xs),
    minY: plot.originMercator.y + Math.min(...ys),
    maxY: plot.originMercator.y + Math.max(...ys),
  };
}

function padMercatorBounds(bounds, ratio) {
  const padX = Math.max(1, (bounds.maxX - bounds.minX) * ratio);
  const padY = Math.max(1, (bounds.maxY - bounds.minY) * ratio);
  return {
    minX: bounds.minX - padX,
    maxX: bounds.maxX + padX,
    minY: bounds.minY - padY,
    maxY: bounds.maxY + padY,
  };
}

function chooseTileZoom(globalBounds, width, height) {
  const targetMetersPerPixel = Math.max(
    (globalBounds.maxX - globalBounds.minX) / Math.max(1, width),
    (globalBounds.maxY - globalBounds.minY) / Math.max(1, height),
  );
  let zoom = clamp(
    Math.round(Math.log2(WEB_MERCATOR_WORLD_SIZE / (TILE_SIZE * targetMetersPerPixel))) + 1,
    10,
    19,
  );
  while (zoom > 10) {
    const range = tileRange(padMercatorBounds(globalBounds, MAP_TILE_PREFETCH_PADDING_RATIO), zoom);
    if (!range || tileCount(range) <= MAX_MAP_TILES) break;
    zoom -= 1;
  }
  return zoom;
}

function tileRange(globalBounds, zoom) {
  const n = 2 ** zoom;
  const minTileX = clamp(Math.floor(mercatorXToTile(globalBounds.minX, zoom)), 0, n - 1);
  const maxTileX = clamp(Math.floor(mercatorXToTile(globalBounds.maxX, zoom)), 0, n - 1);
  const minTileY = clamp(Math.floor(mercatorYToTile(globalBounds.maxY, zoom)), 0, n - 1);
  const maxTileY = clamp(Math.floor(mercatorYToTile(globalBounds.minY, zoom)), 0, n - 1);
  if (maxTileX < minTileX || maxTileY < minTileY) return null;
  return { minX: minTileX, maxX: maxTileX, minY: minTileY, maxY: maxTileY };
}

function tileCount(range) {
  return (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1);
}

function mercatorXToTile(x, zoom) {
  return ((x + WEB_MERCATOR_LIMIT) / WEB_MERCATOR_WORLD_SIZE) * 2 ** zoom;
}

function mercatorYToTile(y, zoom) {
  return ((WEB_MERCATOR_LIMIT - y) / WEB_MERCATOR_WORLD_SIZE) * 2 ** zoom;
}

function tileMercatorBounds(x, y, zoom) {
  const n = 2 ** zoom;
  return {
    left: (x / n) * WEB_MERCATOR_WORLD_SIZE - WEB_MERCATOR_LIMIT,
    right: ((x + 1) / n) * WEB_MERCATOR_WORLD_SIZE - WEB_MERCATOR_LIMIT,
    top: WEB_MERCATOR_LIMIT - (y / n) * WEB_MERCATOR_WORLD_SIZE,
    bottom: WEB_MERCATOR_LIMIT - ((y + 1) / n) * WEB_MERCATOR_WORLD_SIZE,
  };
}

function tileUrl(x, y, zoom) {
  return TILE_URL_TEMPLATE
    .replace("{z}", zoom)
    .replace("{x}", x)
    .replace("{y}", y);
}

function drawMapAttribution(svg, height) {
  const backdrop = svgNode("rect", {
    class: "map-attribution-bg",
    x: 8,
    y: height - 24,
    width: 174,
    height: 16,
    rx: 3,
  });
  svg.appendChild(backdrop);
  svg.appendChild(svgText(14, height - 12, "© OpenStreetMap contributors", "map-attribution"));
}

function alignMetricValues(points, series) {
  if (!points.length || !series.length) return points.map(() => null);
  const values = [];
  let metricIndex = 0;
  for (const point of points) {
    while (
      metricIndex < series.length - 1 &&
      Math.abs(series[metricIndex + 1].timestamp_ns - point.timestamp_ns) <=
        Math.abs(series[metricIndex].timestamp_ns - point.timestamp_ns)
    ) {
      metricIndex += 1;
    }
    values.push(Number(series[metricIndex].value));
  }
  return values;
}

function drawColoredTrajectorySegments(svg, points, xScale, yScale, minValue, maxValue) {
  const binCount = 64;
  const paths = Array.from({ length: binCount }, () => []);
  const range = Math.max(1e-12, maxValue - minValue);
  for (let i = 1; i < points.length; i += 1) {
    const value = Number.isFinite(points[i].metricValue) ? points[i].metricValue : points[i - 1].metricValue;
    const ratio = Number.isFinite(value) ? clamp((value - minValue) / range, 0, 1) : 0;
    const bin = Math.min(binCount - 1, Math.floor(ratio * binCount));
    paths[bin].push(
      `M${xScale(points[i - 1].x).toFixed(2)},${yScale(points[i - 1].y).toFixed(2)}`,
      `L${xScale(points[i].x).toFixed(2)},${yScale(points[i].y).toFixed(2)}`,
    );
  }
  paths.forEach((commands, index) => {
    if (!commands.length) return;
    const value = minValue + (range * (index + 0.5)) / binCount;
    svg.appendChild(svgNode("path", {
      d: commands.join(" "),
      fill: "none",
      stroke: metricColor(value, minValue, maxValue),
      "stroke-width": "6.4",
      "stroke-linecap": "butt",
      "vector-effect": "non-scaling-stroke",
    }));
  });
}

function drawColorLegend(svg, width, height, minValue, maxValue, label) {
  const legendWidth = 150;
  const legendHeight = 8;
  const x = width - legendWidth - 24;
  const y = height - 32;
  const steps = 30;
  for (let i = 0; i < steps; i += 1) {
    const value = minValue + ((maxValue - minValue) * i) / Math.max(1, steps - 1);
    svg.appendChild(svgNode("rect", {
      x: x + (legendWidth * i) / steps,
      y,
      width: legendWidth / steps + 1,
      height: legendHeight,
      fill: metricColor(value, minValue, maxValue),
    }));
  }
  svg.appendChild(svgText(x, y - 6, label, "legend"));
  svg.appendChild(svgText(x, y + 24, formatNumber(minValue), "axis-label"));
  const maxText = svgText(x + legendWidth, y + 24, formatNumber(maxValue), "axis-label");
  maxText.setAttribute("text-anchor", "end");
  svg.appendChild(maxText);
}

function metricColor(value, minValue, maxValue) {
  if (!Number.isFinite(value)) return "#94a3b8";
  const t = Math.max(0, Math.min(1, (value - minValue) / Math.max(1e-12, maxValue - minValue)));
  if (t < 0.5) {
    return interpolateRgb([20, 111, 102], [238, 173, 67], t * 2);
  }
  return interpolateRgb([238, 173, 67], [180, 35, 24], (t - 0.5) * 2);
}

function interpolateRgb(a, b, t) {
  const channel = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

function drawAxes(
  svg,
  width,
  height,
  margin,
  minY,
  maxY,
  points,
  yAxisTitle,
  minX,
  maxX,
  rightAxis = null,
  timeAxisOptions = {},
) {
  const plotBottom = height - margin.bottom;
  const plotRight = width - margin.right;
  svg.appendChild(svgNode("line", { x1: margin.left, y1: margin.top, x2: margin.left, y2: plotBottom, stroke: "#aab4c2" }));
  svg.appendChild(svgNode("line", { x1: margin.left, y1: plotBottom, x2: plotRight, y2: plotBottom, stroke: "#aab4c2" }));
  if (yAxisTitle) {
    const centerY = margin.top + (plotBottom - margin.top) / 2;
    const title = svgText(18, centerY, yAxisTitle, "axis-title");
    title.setAttribute("text-anchor", "middle");
    title.setAttribute("transform", `rotate(-90 18 ${centerY})`);
    svg.appendChild(title);
  }
  for (let i = 0; i <= 4; i += 1) {
    const y = margin.top + ((4 - i) / 4) * (plotBottom - margin.top);
    const value = minY + ((maxY - minY) * i) / 4;
    const isZero = Math.abs(value) <= Math.max(1e-12, Math.abs(maxY - minY) * 1e-9);
    svg.appendChild(svgNode("line", {
      x1: margin.left,
      y1: y,
      x2: plotRight,
      y2: y,
      stroke: isZero ? "#b8c2cf" : "#edf0f4",
      "stroke-width": isZero ? "1.3" : "1",
    }));
    const label = svgText(margin.left - 12, y + 4, formatNumber(value), "axis-label");
    label.setAttribute("text-anchor", "end");
    svg.appendChild(label);
  }
  if (rightAxis) {
    svg.appendChild(svgNode("line", {
      x1: plotRight,
      y1: margin.top,
      x2: plotRight,
      y2: plotBottom,
      stroke: "#aab4c2",
    }));
    if (rightAxis.title) {
      const centerY = margin.top + (plotBottom - margin.top) / 2;
      const title = svgText(width - 18, centerY, rightAxis.title, "axis-title");
      title.setAttribute("text-anchor", "middle");
      title.setAttribute("transform", `rotate(90 ${width - 18} ${centerY})`);
      svg.appendChild(title);
    }
    for (let i = 0; i <= 4; i += 1) {
      const y = margin.top + ((4 - i) / 4) * (plotBottom - margin.top);
      const value = rightAxis.minY + ((rightAxis.maxY - rightAxis.minY) * i) / 4;
      const label = svgText(plotRight + 12, y + 4, formatNumber(value), "axis-label");
      label.setAttribute("text-anchor", "start");
      svg.appendChild(label);
    }
  }
  drawLineTimeAxis(svg, width, height, margin, points, minX, maxX, timeAxisOptions);
}

function drawLineTimeAxis(svg, width, height, margin, points, minX, maxX, timeAxisOptions = {}) {
  const existing = svg.querySelector(".line-x-axis-labels");
  if (existing) existing.remove();
  const group = svgNode("g", { class: "line-x-axis-labels" });
  const plotBottom = height - margin.bottom;
  const plotRight = width - margin.right;
  const plotWidth = plotRight - margin.left;
  const ticks = timeAxisOptions.adaptive
    ? makeAdaptiveTimeTicks(minX, maxX, plotWidth)
    : makeTimeTicks(points, 5, minX, maxX);
  ticks.forEach((point) => {
    const x = margin.left + ((point.timestamp_ns - minX) / Math.max(1, maxX - minX)) * plotWidth;
    const label = timeAxisOptions.adaptive
      ? formatAdaptiveAxisTime(point.timestamp_ns, point.step_ns)
      : formatAxisTime(point.timestamp_label);
    const text = svgText(x, plotBottom + 52, label, "axis-label");
    text.setAttribute("text-anchor", "end");
    text.setAttribute("transform", `rotate(-35 ${x} ${plotBottom + 52})`);
    group.appendChild(text);
  });
  svg.appendChild(group);
}

function drawGrid(svg, width, height, margin) {
  for (let i = 0; i <= 6; i += 1) {
    const x = margin + (i / 6) * (width - margin * 2);
    const y = margin + (i / 6) * (height - margin * 2);
    svg.appendChild(svgNode("line", {
      x1: x,
      y1: margin,
      x2: x,
      y2: height - margin,
      stroke: "#dbe4ed",
      "vector-effect": "non-scaling-stroke",
    }));
    svg.appendChild(svgNode("line", {
      x1: margin,
      y1: y,
      x2: width - margin,
      y2: y,
      stroke: "#dbe4ed",
      "vector-effect": "non-scaling-stroke",
    }));
  }
}

function drawLegend(svg, names, width, palette, options = {}) {
  names.forEach((name, index) => {
    const x = options.x ?? width - 150;
    const y = (options.y ?? 18) + index * 18;
    svg.appendChild(svgNode("line", { x1: x, y1: y, x2: x + 24, y2: y, stroke: palette[index % palette.length], "stroke-width": "2" }));
    svg.appendChild(svgText(x + 30, y + 4, name, "legend"));
  });
}

function drawEmpty(svg, width, height, message) {
  svg.appendChild(svgText(width / 2 - 28, height / 2, message, "empty"));
}

function clearChart(id) {
  document.getElementById(id).innerHTML = "";
}

function makeTimeTicks(points, everySeconds, minX = null, maxX = null) {
  if (!points.length) return [];
  const domainMin = minX ?? points[0].timestamp_ns;
  const domainMax = maxX ?? points[points.length - 1].timestamp_ns;
  const domainPoints = points.filter((point) => point.timestamp_ns >= domainMin && point.timestamp_ns <= domainMax);
  if (!domainPoints.length) {
    return [
      { timestamp_ns: domainMin, timestamp_label: formatTimestampNsLabel(domainMin) },
      { timestamp_ns: domainMax, timestamp_label: formatTimestampNsLabel(domainMax) },
    ];
  }
  if (domainPoints.length <= 12) return domainPoints;
  const firstSec = Math.floor(domainMin / 1e9);
  const lastSec = Math.floor(domainMax / 1e9);
  const durationSec = Math.max(1, lastSec - firstSec);
  const targetTicks = 10;
  const interval = Math.max(everySeconds, Math.ceil(durationSec / targetTicks / 30) * 30);
  const byLabel = [];
  let last = 0;
  domainPoints.forEach((point) => {
    const sec = Math.floor(point.timestamp_ns / 1e9);
    if (!last || sec - last >= interval) {
      byLabel.push(point);
      last = sec;
    }
  });
  return byLabel;
}

function makeAdaptiveTimeTicks(minX, maxX, plotWidth) {
  const domainMin = Number(minX);
  const domainMax = Number(maxX);
  if (!Number.isFinite(domainMin) || !Number.isFinite(domainMax) || domainMax < domainMin) return [];
  const targetTickCount = clamp(Math.round(plotWidth / 100), 6, 10);
  const stepNs = chooseTimeTickStep(domainMin, domainMax, targetTickCount);
  const firstTick = Math.ceil(domainMin / stepNs) * stepNs;
  const ticks = [];
  for (let timestampNs = firstTick; timestampNs <= domainMax; timestampNs += stepNs) {
    ticks.push({ timestamp_ns: timestampNs, step_ns: stepNs });
    if (ticks.length >= 12) break;
  }
  return ticks;
}

function chooseTimeTickStep(minX, maxX, targetTickCount) {
  const range = Math.max(1, maxX - minX);
  let bestStep = TIME_TICK_STEPS_NS[0];
  let bestScore = Infinity;
  TIME_TICK_STEPS_NS.forEach((stepNs) => {
    const firstTick = Math.ceil(minX / stepNs) * stepNs;
    const tickCount = Math.max(0, Math.floor((maxX - firstTick) / stepNs) + 1);
    const outsidePreferredRange = tickCount < 6 ? 6 - tickCount : tickCount > 10 ? tickCount - 10 : 0;
    const score = outsidePreferredRange * 100 + Math.abs(tickCount - targetTickCount);
    if (score < bestScore || (score === bestScore && stepNs < bestStep)) {
      bestScore = score;
      bestStep = stepNs;
    }
  });
  if (range < TIME_TICK_STEPS_NS[0]) return TIME_TICK_STEPS_NS[0];
  return bestStep;
}

function svgNode(name, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}

function svgViewBoxSize(svg) {
  const parts = (svg.getAttribute("viewBox") || "").split(/\s+/).map(Number);
  return {
    width: Number.isFinite(parts[2]) ? parts[2] : 0,
    height: Number.isFinite(parts[3]) ? parts[3] : 0,
  };
}

function setChartWheelHandler(svg, handler) {
  clearChartWheelHandler(svg);
  const listener = (event) => {
    if (!event.ctrlKey) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    handler(event);
  };
  svg.__perfboardWheelHandler = listener;
  svg.addEventListener("wheel", listener, { passive: false, capture: true });
}

function clearChartWheelHandler(svg) {
  if (!svg.__perfboardWheelHandler) return;
  svg.removeEventListener("wheel", svg.__perfboardWheelHandler, true);
  svg.__perfboardWheelHandler = null;
}

function wheelZoomDelta(event) {
  const deltaX = Number(event.deltaX) || 0;
  const deltaY = Number(event.deltaY) || 0;
  let delta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
  if (event.deltaMode === 1) delta *= 16;
  if (event.deltaMode === 2) delta *= 400;
  return delta;
}

function svgText(x, y, text, className) {
  const node = svgNode("text", { x, y, class: className });
  node.textContent = text;
  return node;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `Request failed: ${url}`);
  return payload;
}

function setStatus(message) {
  document.getElementById("status").textContent = message;
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  const numeric = Number(value);
  if (Math.abs(numeric) < 0.001 && numeric !== 0) return numeric.toExponential(3);
  return numeric.toFixed(6);
}

function formatSignificantNumber(value, digits = 3) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "";
  if (numeric === 0) return "0";
  return numeric.toPrecision(digits);
}

function formatChartInputNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "";
  return numeric.toFixed(6);
}

function formatFrequency(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "";
  if (Math.abs(numeric) < 0.01 && numeric !== 0) return numeric.toFixed(3);
  return numeric.toFixed(2);
}

function formatAxisTime(label) {
  if (!label || label.length < 14) return label || "";
  return `${label.slice(8, 10)}:${label.slice(10, 12)}:${label.slice(12, 14)}`;
}

function formatAdaptiveAxisTime(timestampNs, stepNs) {
  const date = new Date(Number(timestampNs) / 1e6);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value, length = 2) => String(value).padStart(length, "0");
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  if (stepNs >= 60e9) return `${hours}:${minutes}`;
  if (stepNs >= 1e9) return `${hours}:${minutes}:${seconds}`;
  if (stepNs >= 100e6) {
    return `${hours}:${minutes}:${seconds}.${Math.floor(date.getMilliseconds() / 100)}`;
  }
  return `${hours}:${minutes}:${seconds}.${pad(date.getMilliseconds(), 3)}`;
}

function formatTimestampNsLabel(timestampNs) {
  const date = new Date(Number(timestampNs) / 1e6);
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("");
}

function signalDisplayName(signalKey) {
  if (!signalKey) return "";
  return signalLabels[signalKey] || signalKey.replace(/^rollout_/, "").replaceAll("_", " ");
}

function runTypeLabel(runType) {
  return runTypeLabels[runType] || runType;
}

function runTypeOptions(selectedType) {
  return Object.entries(runTypeLabels).map(([value, label]) => (
    `<option value="${value}"${value === selectedType ? " selected" : ""}>${escapeHtml(label)}</option>`
  )).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}
