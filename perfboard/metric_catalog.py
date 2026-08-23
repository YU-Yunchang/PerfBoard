from __future__ import annotations


RUN_TYPE_SIGNAL_ALLOWLISTS: dict[str, frozenset[str]] = {
    "shadow": frozenset(
        {
            "rollout_mae",
            "rollout_rmse",
            "policy_rollout_station_mae",
            "policy_rollout_station_rmse",
            "sim_rollout_position_ade",
            "sim_rollout_position_fde",
            "sim_rollout_position_ade_y",
            "sim_rollout_position_ade_x",
            "vehicle_speed",
        }
    ),
    "closed_loop": frozenset(
        {
            "closed_loop_lateral_error",
            "closed_loop_actual_speed",
            "closed_loop_reference_speed",
            "closed_loop_speed_tracking_error",
            "closed_loop_station_error",
            "closed_loop_target_angle",
            "actual_steering_angle",
            "closed_loop_target_acceleration",
            "closed_loop_target_torque",
            "closed_loop_path_curvature",
            "closed_loop_reference_acceleration",
            "closed_loop_active",
        }
    ),
    "data_collection": frozenset(
        {
            "vehicle_speed",
            "vehicle_yaw_rate",
            "actual_steering_angle",
            "localization_longitudinal_acceleration",
        }
    ),
}


def signal_allowlist(run_type: str) -> frozenset[str]:
    try:
        return RUN_TYPE_SIGNAL_ALLOWLISTS[run_type]
    except KeyError as exc:
        raise ValueError(f"invalid run type: {run_type}") from exc
