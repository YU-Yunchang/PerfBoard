from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Iterable

from .protobuf_lite import fixed64_to_double, iter_fields
from .record_reader import CyberRecordLiteReader, TimedMessage
from .metric_catalog import signal_allowlist


POLICY_ROLLOUT_TOPIC = "/hirain/control/policy_imagined_rollout_traj"
SIMULATOR_ROLLOUT_TOPIC = "/hirain/control/simulator_imagined_rollout_traj"
GLOBAL_POSE_TOPIC = "/hirain/localization/global_pose"
CONTROL_DEBUG_TOPIC = "/hirain/control/control_debug"
RINA_CONTROL_TOPIC = "/rina/control"
CONTROL_SIGNAL_TOPIC = "/hirain/control/control_signal"
VEHICLE_INFO_TOPIC = "/hirain/eth/Vehicle_Info_Any"
CANBUS_TOPICS = {"/hirain/canbus/abstract_can", "/rina/canbus/abstract_can"}
TARGET_TOPICS = {
    POLICY_ROLLOUT_TOPIC,
    SIMULATOR_ROLLOUT_TOPIC,
    GLOBAL_POSE_TOPIC,
    CONTROL_DEBUG_TOPIC,
    RINA_CONTROL_TOPIC,
    CONTROL_SIGNAL_TOPIC,
    *CANBUS_TOPICS,
}
STANDARD_GRAVITY = 9.80665
CLOSED_LOOP_FEEDBACK_MAX_AGE_NS = 200_000_000

SCALAR_FIELD_MAPPINGS = {
    POLICY_ROLLOUT_TOPIC: {
        2: "rollout_mae",
        3: "rollout_rmse",
        26: "policy_rollout_station_mae",
        27: "policy_rollout_station_rmse",
    },
    SIMULATOR_ROLLOUT_TOPIC: {
        2: "sim_rollout_position_ade",
        3: "sim_rollout_position_fde",
        26: "sim_rollout_position_ade_y",
        28: "sim_rollout_position_ade_x",
    },
}

CONTROL_DEBUG_DOUBLE_MAPPINGS = {
    (22, 4, 1): "closed_loop_lateral_error",
    (22, 1, 2): "closed_loop_station_error",
    (22, 1, 5): "closed_loop_reference_speed",
    (22, 1, 25): "closed_loop_actual_speed",
    (22, 1, 26): "closed_loop_reference_acceleration",
    (40,): "closed_loop_path_curvature",
}

PRIMARY_LATERAL_ERROR_PATH = (22, 4, 1)
FALLBACK_LATERAL_ERROR_PATH = (22, 2, 1)

CONTROL_SIGNAL_DOUBLE_MAPPINGS = {
    (3,): "closed_loop_target_acceleration",
    (5,): "closed_loop_target_torque",
    (6,): "closed_loop_target_angle",
}

CANBUS_DOUBLE_MAPPINGS = {
    (7, 1): ("vehicle_speed", 1.0),
    (7, 9): ("vehicle_yaw_rate", 1.0),
    (7, 10): ("vehicle_lateral_acceleration", STANDARD_GRAVITY),
    (7, 11): ("vehicle_longitudinal_acceleration", STANDARD_GRAVITY),
    (8, 1): ("actual_steering_angle", 1.0),
    (8, 2): ("steering_angle_speed", 1.0),
    (8, 5): ("steering_torque", 1.0),
    (4, 2): ("accelerator_pedal_position", 1.0),
}


@dataclass(frozen=True)
class ScalarSample:
    signal_key: str
    timestamp_ns: int
    timestamp_label: str
    value: float


@dataclass(frozen=True)
class TrajectoryPoint:
    timestamp_ns: int
    timestamp_label: str
    lon: float
    lat: float
    height: float | None


@dataclass
class ExtractedRecord:
    scalar_samples: list[ScalarSample]
    trajectory_points: list[TrajectoryPoint]


@dataclass
class ClosedLoopActivationState:
    timestamp_ns: int | None = None
    eps_lc_control_status: int = 0
    driver_override: int = 0
    brake_pedal_status: int = 0

    def update(self, payload: bytes, timestamp_ns: int) -> None:
        values = parse_vehicle_info_control_state(payload)
        self.timestamp_ns = timestamp_ns
        self.eps_lc_control_status = values["eps_lc_control_status"]
        self.driver_override = values["driver_override"]
        self.brake_pedal_status = values["brake_pedal_status"]

    def is_active(self, control_enabled: bool, timestamp_ns: int) -> bool:
        if not control_enabled or self.timestamp_ns is None:
            return False
        age_ns = timestamp_ns - self.timestamp_ns
        return (
            0 <= age_ns <= CLOSED_LOOP_FEEDBACK_MAX_AGE_NS
            and self.eps_lc_control_status == 1
            and self.driver_override == 0
            and self.brake_pedal_status == 0
        )


@dataclass
class ClosedLoopLateralErrorSources:
    """Collect the old and new lateral-error schemas for one record file."""

    primary_samples: list[ScalarSample] = field(default_factory=list)
    fallback_samples: list[ScalarSample] = field(default_factory=list)

    def add_primary(self, payload: bytes, timestamp_ns: int, label: str) -> None:
        value = parse_nested_double(payload, PRIMARY_LATERAL_ERROR_PATH)
        if value is not None:
            self.primary_samples.append(
                ScalarSample("closed_loop_lateral_error", timestamp_ns, label, value)
            )

    def add_fallback(self, payload: bytes, timestamp_ns: int, label: str) -> None:
        value = parse_nested_double(payload, FALLBACK_LATERAL_ERROR_PATH)
        if value is not None:
            self.fallback_samples.append(
                ScalarSample("closed_loop_lateral_error", timestamp_ns, label, value)
            )

    def selected_samples(self) -> list[ScalarSample]:
        return self.primary_samples or self.fallback_samples


def extract_record(
    path: str | Path,
    run_type: str = "shadow",
    closed_loop_state: ClosedLoopActivationState | None = None,
) -> ExtractedRecord:
    allowed_signals = signal_allowlist(run_type)
    target_topics = target_topics_for_signals(allowed_signals)
    if "closed_loop_active" in allowed_signals:
        target_topics.add(VEHICLE_INFO_TOPIC)
        closed_loop_state = closed_loop_state or ClosedLoopActivationState()
    reader = CyberRecordLiteReader(path)
    scalars: list[ScalarSample] = []
    trajectory: list[TrajectoryPoint] = []
    lateral_error_sources = (
        ClosedLoopLateralErrorSources()
        if "closed_loop_lateral_error" in allowed_signals
        else None
    )

    for message in reader.iter_messages(target_topics):
        label = format_timestamp_label(message.timestamp_ns)
        if message.topic in SCALAR_FIELD_MAPPINGS:
            for signal_key, value in parse_scalar_metrics(
                message.topic,
                message.payload,
                allowed_signals,
            ).items():
                scalars.append(ScalarSample(signal_key, message.timestamp_ns, label, value))
        elif message.topic == CONTROL_DEBUG_TOPIC:
            field_mapping = {
                path: signal_key
                for path, signal_key in CONTROL_DEBUG_DOUBLE_MAPPINGS.items()
                if signal_key in allowed_signals and signal_key != "closed_loop_lateral_error"
            }
            values = parse_nested_doubles(message.payload, field_mapping)
            if lateral_error_sources is not None:
                lateral_error_sources.add_primary(message.payload, message.timestamp_ns, label)
            for signal_key, value in values.items():
                scalars.append(ScalarSample(signal_key, message.timestamp_ns, label, value))
            actual_speed = values.get("closed_loop_actual_speed")
            reference_speed = values.get("closed_loop_reference_speed")
            if (
                "closed_loop_speed_tracking_error" in allowed_signals
                and actual_speed is not None
                and reference_speed is not None
            ):
                scalars.append(
                    ScalarSample(
                        "closed_loop_speed_tracking_error",
                        message.timestamp_ns,
                        label,
                        reference_speed - actual_speed,
                    )
                )
        elif message.topic == RINA_CONTROL_TOPIC and lateral_error_sources is not None:
            lateral_error_sources.add_fallback(message.payload, message.timestamp_ns, label)
        elif message.topic == VEHICLE_INFO_TOPIC and closed_loop_state is not None:
            closed_loop_state.update(message.payload, message.timestamp_ns)
        elif message.topic == CONTROL_SIGNAL_TOPIC:
            control_enabled = parse_root_bool(message.payload, 2)
            if "closed_loop_active" in allowed_signals and closed_loop_state is not None:
                scalars.append(
                    ScalarSample(
                        "closed_loop_active",
                        message.timestamp_ns,
                        label,
                        float(closed_loop_state.is_active(control_enabled, message.timestamp_ns)),
                    )
                )
            if "control_noa_enable" in allowed_signals:
                scalars.append(
                    ScalarSample(
                        "control_noa_enable",
                        message.timestamp_ns,
                        label,
                        float(control_enabled),
                    )
                )
            field_mapping = {
                path: signal_key
                for path, signal_key in CONTROL_SIGNAL_DOUBLE_MAPPINGS.items()
                if signal_key in allowed_signals
            }
            values = parse_nested_doubles(
                message.payload,
                field_mapping,
                root_defaults=True,
            )
            for signal_key, value in values.items():
                scalars.append(ScalarSample(signal_key, message.timestamp_ns, label, value))
        elif message.topic == GLOBAL_POSE_TOPIC:
            point, longitudinal_acceleration = parse_global_pose_values(
                message,
                label,
                include_longitudinal_acceleration=(
                    "localization_longitudinal_acceleration" in allowed_signals
                ),
            )
            if point is not None:
                trajectory.append(point)
            if longitudinal_acceleration is not None:
                scalars.append(
                    ScalarSample(
                        "localization_longitudinal_acceleration",
                        message.timestamp_ns,
                        label,
                        longitudinal_acceleration,
                    )
                )
        elif message.topic in CANBUS_TOPICS:
            for signal_key, value in parse_canbus_metrics(message.payload, allowed_signals).items():
                scalars.append(ScalarSample(signal_key, message.timestamp_ns, label, value))

    if lateral_error_sources is not None:
        scalars.extend(lateral_error_sources.selected_samples())

    return ExtractedRecord(scalar_samples=scalars, trajectory_points=trajectory)


def target_topics_for_signals(allowed_signals: frozenset[str]) -> set[str]:
    topics = {GLOBAL_POSE_TOPIC}
    for topic, mapping in SCALAR_FIELD_MAPPINGS.items():
        if allowed_signals.intersection(mapping.values()):
            topics.add(topic)
    if allowed_signals.intersection(CONTROL_DEBUG_DOUBLE_MAPPINGS.values()):
        topics.add(CONTROL_DEBUG_TOPIC)
    if "closed_loop_lateral_error" in allowed_signals:
        topics.add(RINA_CONTROL_TOPIC)
    if (
        allowed_signals.intersection({"control_noa_enable", "closed_loop_active"})
        or allowed_signals.intersection(CONTROL_SIGNAL_DOUBLE_MAPPINGS.values())
    ):
        topics.add(CONTROL_SIGNAL_TOPIC)
    canbus_signals = {item[0] for item in CANBUS_DOUBLE_MAPPINGS.values()} | {"driver_braking_active"}
    if allowed_signals.intersection(canbus_signals):
        topics.update(CANBUS_TOPICS)
    return topics


def extract_closed_loop_lateral_error(path: str | Path) -> list[ScalarSample]:
    """Read only the lateral-error candidates, preferring the legacy schema."""
    sources = ClosedLoopLateralErrorSources()
    reader = CyberRecordLiteReader(path)
    for message in reader.iter_messages({CONTROL_DEBUG_TOPIC, RINA_CONTROL_TOPIC}):
        label = format_timestamp_label(message.timestamp_ns)
        if message.topic == CONTROL_DEBUG_TOPIC:
            sources.add_primary(message.payload, message.timestamp_ns, label)
        elif message.topic == RINA_CONTROL_TOPIC:
            sources.add_fallback(message.payload, message.timestamp_ns, label)
    return sources.selected_samples()


def extract_closed_loop_activation(
    path: str | Path,
    state: ClosedLoopActivationState | None = None,
) -> list[ScalarSample]:
    activation_state = state or ClosedLoopActivationState()
    samples: list[ScalarSample] = []
    reader = CyberRecordLiteReader(path)
    for message in reader.iter_messages({CONTROL_SIGNAL_TOPIC, VEHICLE_INFO_TOPIC}):
        if message.topic == VEHICLE_INFO_TOPIC:
            activation_state.update(message.payload, message.timestamp_ns)
            continue
        enabled = parse_root_bool(message.payload, 2)
        samples.append(
            ScalarSample(
                "closed_loop_active",
                message.timestamp_ns,
                format_timestamp_label(message.timestamp_ns),
                float(activation_state.is_active(enabled, message.timestamp_ns)),
            )
        )
    return samples


def parse_scalar_metrics(
    topic: str,
    payload: bytes,
    allowed_signals: frozenset[str] | None = None,
) -> dict[str, float]:
    field_mapping = {
        field_number: signal_key
        for field_number, signal_key in SCALAR_FIELD_MAPPINGS.get(topic, {}).items()
        if allowed_signals is None or signal_key in allowed_signals
    }
    values: dict[str, float] = {}
    for field in iter_fields(payload):
        signal_key = field_mapping.get(field.number)
        if field.wire_type != 1 or signal_key is None:
            continue
        values[signal_key] = fixed64_to_double(field.value)
    return values


def parse_nested_doubles(
    payload: bytes,
    field_mapping: dict[tuple[int, ...], str],
    root_defaults: bool = False,
) -> dict[str, float]:
    values: dict[str, float] = {}
    for path, signal_key in field_mapping.items():
        value = parse_nested_double(payload, path, root_default=root_defaults)
        if value is not None:
            values[signal_key] = value
    return values


def parse_nested_double(payload: bytes, path: tuple[int, ...], root_default: bool = False) -> float | None:
    current = payload
    for index, field_number in enumerate(path):
        field = next((item for item in iter_fields(current) if item.number == field_number), None)
        if field is None:
            if index == len(path) - 1 and (root_default or index > 0):
                return 0.0
            return None
        if index < len(path) - 1:
            if field.wire_type != 2:
                return None
            current = bytes(field.value)
            continue
        if field.wire_type != 1:
            return None
        return fixed64_to_double(field.value)
    return None


def parse_root_bool(payload: bytes, field_number: int) -> bool:
    field = next((item for item in iter_fields(payload) if item.number == field_number), None)
    return bool(field.value) if field is not None and field.wire_type == 0 else False


def parse_vehicle_info_control_state(payload: bytes) -> dict[str, int]:
    values = {
        "brake_pedal_status": 0,
        "driver_override": 0,
        "eps_lc_control_status": 0,
    }
    field_names = {
        15: "brake_pedal_status",
        22: "driver_override",
        35: "eps_lc_control_status",
    }
    for field in iter_fields(payload):
        if field.number > 35:
            break
        signal_name = field_names.get(field.number)
        if signal_name is not None and field.wire_type == 0:
            values[signal_name] = int(field.value)
    return values


def parse_canbus_metrics(
    payload: bytes,
    allowed_signals: frozenset[str] | None = None,
) -> dict[str, float]:
    values: dict[str, float] = {}
    for path, (signal_key, scale) in CANBUS_DOUBLE_MAPPINGS.items():
        if allowed_signals is not None and signal_key not in allowed_signals:
            continue
        value = parse_nested_double(payload, path)
        if value is not None:
            values[signal_key] = value * scale

    brake = nested_message(payload, (5,)) if allowed_signals is None or "driver_braking_active" in allowed_signals else None
    if brake is not None:
        values["driver_braking_active"] = float(parse_root_bool(brake, 1))
    return values


def nested_message(payload: bytes, path: tuple[int, ...]) -> bytes | None:
    current = payload
    for field_number in path:
        field = next((item for item in iter_fields(current) if item.number == field_number), None)
        if field is None or field.wire_type != 2:
            return None
        current = bytes(field.value)
    return current


def parse_global_pose_values(
    message: TimedMessage,
    label: str,
    include_longitudinal_acceleration: bool = False,
) -> tuple[TrajectoryPoint | None, float | None]:
    point = None
    longitudinal_acceleration = None
    for field in iter_fields(message.payload):
        if field.wire_type != 2:
            continue
        if field.number == 4:
            lon = None
            lat = None
            height = None
            for nested in iter_fields(bytes(field.value)):
                if nested.wire_type != 1:
                    continue
                if nested.number == 1:
                    lon = fixed64_to_double(nested.value)
                elif nested.number == 2:
                    lat = fixed64_to_double(nested.value)
                elif nested.number == 3:
                    height = fixed64_to_double(nested.value)
            if lon is not None and lat is not None:
                point = TrajectoryPoint(message.timestamp_ns, label, lon, lat, height)
        elif include_longitudinal_acceleration and field.number == 12:
            x_field = next(
                (
                    nested
                    for nested in iter_fields(bytes(field.value))
                    if nested.number == 1 and nested.wire_type == 1
                ),
                None,
            )
            if x_field is not None:
                longitudinal_acceleration = fixed64_to_double(x_field.value)
    return point, longitudinal_acceleration


def parse_global_pose(message: TimedMessage, label: str) -> TrajectoryPoint | None:
    point, _ = parse_global_pose_values(message, label)
    return point


def format_timestamp_label(timestamp_ns: int) -> str:
    return datetime.fromtimestamp(timestamp_ns / 1_000_000_000.0).strftime("%Y%m%d%H%M%S")
