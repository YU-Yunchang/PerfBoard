from __future__ import annotations

import struct
import tempfile
import unittest
from pathlib import Path

from perfboard.extractors import (
    ClosedLoopActivationState,
    ClosedLoopLateralErrorSources,
    ScalarSample,
    TrajectoryPoint,
    parse_global_pose_values,
    parse_vehicle_info_control_state,
    target_topics_for_signals,
)
from perfboard.metric_catalog import signal_allowlist
from perfboard.record_reader import TimedMessage
from perfboard.storage import (
    build_histogram,
    connect,
    create_run,
    delete_run,
    downsample_peak_preserving,
    init_db,
    get_histogram_values,
    insert_record_file,
    insert_scalar_samples,
    insert_trajectory_points,
    suppress_short_closed_loop_active_segments,
)


def fixed64_field(number: int, value: float) -> bytes:
    return bytes([(number << 3) | 1]) + struct.pack("<d", value)


def message_field(number: int, payload: bytes) -> bytes:
    return encode_varint((number << 3) | 2) + encode_varint(len(payload)) + payload


def encode_varint(value: int) -> bytes:
    result = bytearray()
    while value > 0x7F:
        result.append((value & 0x7F) | 0x80)
        value >>= 7
    result.append(value)
    return bytes(result)


def varint_field(number: int, value: int) -> bytes:
    return encode_varint(number << 3) + encode_varint(value)


class ExtractorTests(unittest.TestCase):
    def test_closed_loop_lateral_error_prefers_legacy_source(self) -> None:
        primary_payload = message_field(
            22,
            message_field(4, fixed64_field(1, 1.25)),
        )
        fallback_payload = message_field(
            22,
            message_field(2, fixed64_field(1, -0.5)),
        )
        sources = ClosedLoopLateralErrorSources()
        sources.add_fallback(fallback_payload, 100, "100")
        sources.add_primary(primary_payload, 200, "200")

        self.assertEqual(
            sources.selected_samples(),
            [ScalarSample("closed_loop_lateral_error", 200, "200", 1.25)],
        )

    def test_closed_loop_lateral_error_uses_rina_fallback(self) -> None:
        fallback_payload = message_field(
            22,
            message_field(2, fixed64_field(1, -0.5)),
        )
        sources = ClosedLoopLateralErrorSources()
        sources.add_fallback(fallback_payload, 100, "100")

        self.assertEqual(
            sources.selected_samples(),
            [ScalarSample("closed_loop_lateral_error", 100, "100", -0.5)],
        )

    def test_closed_loop_lateral_error_targets_both_topics(self) -> None:
        topics = target_topics_for_signals(signal_allowlist("closed_loop"))
        self.assertIn("/hirain/control/control_debug", topics)
        self.assertIn("/rina/control", topics)

    def test_data_collection_allowlist_is_minimal(self) -> None:
        self.assertEqual(
            signal_allowlist("data_collection"),
            {
                "vehicle_speed",
                "vehicle_yaw_rate",
                "actual_steering_angle",
                "localization_longitudinal_acceleration",
            },
        )

    def test_closed_loop_allowlist_uses_real_activation(self) -> None:
        signals = signal_allowlist("closed_loop")
        self.assertIn("closed_loop_active", signals)
        self.assertNotIn("control_noa_enable", signals)

    def test_global_pose_extracts_llh_and_vrf_x_together(self) -> None:
        llh = fixed64_field(1, 116.5) + fixed64_field(2, 40.0) + fixed64_field(3, 42.0)
        acceleration = fixed64_field(1, 0.35) + fixed64_field(2, -0.1) + fixed64_field(3, 9.8)
        message = TimedMessage(
            topic="/hirain/localization/global_pose",
            timestamp_ns=1_000_000_000,
            payload=message_field(4, llh) + message_field(12, acceleration),
        )
        point, longitudinal_acceleration = parse_global_pose_values(
            message,
            "19700101000001",
            include_longitudinal_acceleration=True,
        )
        self.assertIsNotNone(point)
        self.assertAlmostEqual(point.lon, 116.5)
        self.assertAlmostEqual(point.lat, 40.0)
        self.assertAlmostEqual(longitudinal_acceleration, 0.35)

    def test_vehicle_info_control_state_fields(self) -> None:
        payload = varint_field(15, 1) + varint_field(22, 1) + varint_field(35, 2)
        self.assertEqual(
            parse_vehicle_info_control_state(payload),
            {
                "brake_pedal_status": 1,
                "driver_override": 1,
                "eps_lc_control_status": 2,
            },
        )

    def test_closed_loop_activation_requires_fresh_dual_axis_control(self) -> None:
        state = ClosedLoopActivationState()
        state.update(
            varint_field(15, 0) + varint_field(22, 0) + varint_field(35, 1),
            1_000_000_000,
        )
        self.assertTrue(state.is_active(True, 1_100_000_000))
        self.assertFalse(state.is_active(False, 1_100_000_000))
        self.assertFalse(state.is_active(True, 1_200_000_001))

        state.update(
            varint_field(15, 0) + varint_field(22, 1) + varint_field(35, 1),
            2_000_000_000,
        )
        self.assertFalse(state.is_active(True, 2_010_000_000))

        state.update(
            varint_field(15, 0) + varint_field(22, 0) + varint_field(35, 2),
            3_000_000_000,
        )
        self.assertFalse(state.is_active(True, 3_010_000_000))

        state.update(
            varint_field(15, 1) + varint_field(22, 0) + varint_field(35, 1),
            4_000_000_000,
        )
        self.assertFalse(state.is_active(True, 4_010_000_000))


class StorageTests(unittest.TestCase):
    def test_short_closed_loop_active_segments_are_suppressed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            conn = connect(Path(directory) / "perfboard.sqlite3")
            init_db(conn)
            run_id = create_run(conn, "closed", "v1", "closed_loop", "/records")
            samples = [
                ScalarSample("closed_loop_active", index * 100_000_000, str(index), 1.0)
                for index in range(50)
            ]
            samples.append(ScalarSample("closed_loop_active", 5_000_000_000, "50", 0.0))
            samples.extend(
                ScalarSample(
                    "closed_loop_active",
                    10_000_000_000 + index * 100_000_000,
                    str(100 + index),
                    1.0,
                )
                for index in range(51)
            )
            samples.extend(
                [
                    ScalarSample("closed_loop_active", 20_000_000_000, "200", 1.0),
                    ScalarSample("closed_loop_active", 20_300_000_000, "203", 1.0),
                ]
            )
            insert_scalar_samples(conn, run_id, samples)
            result = suppress_short_closed_loop_active_segments(conn, run_id)
            values = [
                row[0]
                for row in conn.execute(
                    """
                    select value
                    from scalar_samples
                    where run_id = ? and signal_key = 'closed_loop_active'
                    order by timestamp_ns, id
                    """,
                    (run_id,),
                )
            ]
            self.assertEqual(result, {"suppressed_segments": 3, "suppressed_samples": 52})
            self.assertEqual(values[:50], [0.0] * 50)
            self.assertEqual(values[51:102], [1.0] * 51)
            self.assertEqual(values[-2:], [0.0, 0.0])
            conn.close()

    def test_closed_loop_histogram_uses_real_activation(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            conn = connect(Path(directory) / "perfboard.sqlite3")
            init_db(conn)
            run_id = create_run(conn, "closed", "v1", "closed_loop", "/records")
            insert_scalar_samples(
                conn,
                run_id,
                [
                    ScalarSample("closed_loop_lateral_error", 100, "100", 1.0),
                    ScalarSample("closed_loop_lateral_error", 200, "200", 2.0),
                    ScalarSample("closed_loop_active", 100, "100", 0.0),
                    ScalarSample("closed_loop_active", 200, "200", 1.0),
                    ScalarSample("control_noa_enable", 100, "100", 1.0),
                    ScalarSample("control_noa_enable", 200, "200", 0.0),
                ],
            )
            conn.commit()
            filter_mode, values = get_histogram_values(
                conn,
                run_id,
                "closed_loop_lateral_error",
            )
            self.assertEqual(filter_mode, "closed_loop_active")
            self.assertEqual(values, [2.0])
            conn.close()

    def test_delete_run_cascades_parsed_data(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "perfboard.sqlite3"
            conn = connect(db_path)
            init_db(conn)
            run_id = create_run(conn, "test", "v1", "shadow", "/records")
            insert_record_file(conn, run_id, "/records/sample.record", 100)
            insert_scalar_samples(
                conn,
                run_id,
                [ScalarSample("rollout_rmse", 1, "19700101000000", 0.1)],
            )
            insert_trajectory_points(
                conn,
                run_id,
                [TrajectoryPoint(1, "19700101000000", 116.5, 40.0, 10.0)],
            )
            conn.commit()
            delete_run(conn, run_id)
            self.assertEqual(conn.execute("select count(*) from runs").fetchone()[0], 0)
            self.assertEqual(conn.execute("select count(*) from record_files").fetchone()[0], 0)
            self.assertEqual(conn.execute("select count(*) from scalar_samples").fetchone()[0], 0)
            self.assertEqual(conn.execute("select count(*) from trajectory_points").fetchone()[0], 0)
            conn.close()

    def test_peak_downsampling_keeps_extrema_and_order(self) -> None:
        points = [
            {"timestamp_ns": index, "timestamp_label": str(index), "value": float(index % 11)}
            for index in range(10_000)
        ]
        points[4_321]["value"] = -123.0
        points[7_654]["value"] = 456.0
        sampled = downsample_peak_preserving(points, 2_000)
        self.assertLessEqual(len(sampled), 2_000)
        self.assertEqual([item["timestamp_ns"] for item in sampled], sorted(item["timestamp_ns"] for item in sampled))
        self.assertIn(-123.0, [item["value"] for item in sampled])
        self.assertIn(456.0, [item["value"] for item in sampled])

    def test_signed_histogram_is_symmetric(self) -> None:
        result = build_histogram([-2.0, -1.0, 0.0, 3.0], bin_count=8)
        self.assertTrue(result["symmetric"])
        self.assertEqual(result["x_min"], -3.0)
        self.assertEqual(result["x_max"], 3.0)
        self.assertAlmostEqual(sum(item["frequency"] for item in result["bins"]), 1.0)


if __name__ == "__main__":
    unittest.main()
