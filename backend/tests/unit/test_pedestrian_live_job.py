from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import Mock

import pytest

from jobs import pedestrian_live


def test_parse_sensing_datetime_preserves_source_timezone():
    parsed = pedestrian_live.parse_sensing_datetime("2026-05-15T10:10:00+10:00")

    assert parsed == datetime(2026, 5, 15, 0, 10, tzinfo=timezone.utc)


def test_aggregate_sensor_windows_counts_last_15_minutes_and_tracks_last_hour():
    now = datetime(2026, 5, 15, 0, 15, tzinfo=timezone.utc)
    raw_rows = [
        {
            "location_id": 1,
            "sensing_datetime": "2026-05-15T10:10:00+10:00",
            "total_of_directions": 5,
        },
        {
            "location_id": 1,
            "sensing_datetime": "2026-05-15T10:02:00+10:00",
            "total_of_directions": 6,
        },
        {
            "location_id": 2,
            "sensing_datetime": "2026-05-15T09:35:00+10:00",
            "total_of_directions": 9,
        },
        {
            "location_id": 3,
            "sensing_datetime": "2026-05-15T08:50:00+10:00",
            "total_of_directions": 99,
        },
        {
            "location_id": "bad",
            "sensing_datetime": "2026-05-15T10:10:00+10:00",
            "total_of_directions": 4,
        },
    ]

    window = pedestrian_live.aggregate_sensor_windows(raw_rows, now=now)

    assert window.sensor_15min == {1: 11}
    assert window.sensor_60min == {1, 2}
    assert window.window_start == datetime(2026, 5, 15, 0, 0, tzinfo=timezone.utc)
    assert window.window_end == now


def test_aggregate_sensor_windows_keeps_zero_counts():
    now = datetime(2026, 5, 15, 0, 15, tzinfo=timezone.utc)
    raw_rows = [
        {
            "location_id": 1,
            "sensing_datetime": "2026-05-15T10:10:00+10:00",
            "total_of_directions": 0,
        }
    ]

    window = pedestrian_live.aggregate_sensor_windows(raw_rows, now=now)

    assert window.sensor_15min == {1: 0}
    assert window.sensor_60min == {1}


@pytest.mark.parametrize(
    ("count", "expected"),
    [
        (40, ("Calm", "Green")),
        (41, ("Moderate", "Amber")),
        (200, ("Moderate", "Amber")),
        (201, ("Crowded", "Red")),
    ],
)
def test_classify_crowd_uses_validated_thresholds(count, expected):
    assert pedestrian_live.classify_crowd(count) == expected


@pytest.mark.parametrize(
    ("current_count", "hourly_avg", "sample_count", "expected"),
    [
        (140, Decimal("400"), 12, "Busier"),
        (60, Decimal("400"), 12, "Quieter"),
        (100, Decimal("400"), 12, "Typical"),
        (100, Decimal("400"), 9, "Unknown"),
        (100, None, 12, "Unknown"),
    ],
)
def test_classify_vs_typical_compares_against_15_minute_average(
    current_count,
    hourly_avg,
    sample_count,
    expected,
):
    assert pedestrian_live.classify_vs_typical(current_count, hourly_avg, sample_count) == expected


def test_melbourne_day_hour_handles_daylight_saving_time():
    now = datetime(2026, 1, 1, 13, 30, tzinfo=timezone.utc)

    assert pedestrian_live._melbourne_day_hour(now) == (4, 0)


def test_build_live_rows_handles_current_quiet_and_stale_sensors():
    now = datetime(2026, 5, 15, 0, 15, tzinfo=timezone.utc)
    window = pedestrian_live.SensorWindow(
        sensor_15min={1: 220},
        sensor_60min={1, 2},
        window_start=datetime(2026, 5, 15, 0, 0, tzinfo=timezone.utc),
        window_end=now,
    )

    rows = pedestrian_live.build_live_rows(
        window=window,
        active_sensor_ids=[1, 2, 3],
        historical_avgs={1: (Decimal("400"), 20)},
        fetched_at=now,
    )

    assert rows == [
        {
            "sensor_id": 1,
            "window_start": datetime(2026, 5, 15, 0, 0),
            "window_end": datetime(2026, 5, 15, 0, 15),
            "total_count": 220,
            "crowd_level": "Crowded",
            "colour": "Red",
            "vs_typical": "Busier",
            "fetched_at": datetime(2026, 5, 15, 0, 15),
        },
        {
            "sensor_id": 2,
            "window_start": datetime(2026, 5, 15, 0, 0),
            "window_end": datetime(2026, 5, 15, 0, 15),
            "total_count": 0,
            "crowd_level": "Calm",
            "colour": "Green",
            "vs_typical": "Quieter",
            "fetched_at": datetime(2026, 5, 15, 0, 15),
        },
        {
            "sensor_id": 3,
            "window_start": datetime(2026, 5, 15, 0, 0),
            "window_end": datetime(2026, 5, 15, 0, 15),
            "total_count": 0,
            "crowd_level": "Stale",
            "colour": "Grey",
            "vs_typical": "Unknown",
            "fetched_at": datetime(2026, 5, 15, 0, 15),
        },
    ]


def test_replace_live_rows_skips_truncate_when_no_rows():
    connection = Mock()

    inserted = pedestrian_live.replace_live_rows(connection, [])

    assert inserted == 0
    connection.execute.assert_not_called()


def test_replace_live_rows_truncates_and_bulk_inserts_inside_transaction():
    connection = Mock()
    rows = [
        {
            "sensor_id": 1,
            "window_start": datetime(2026, 5, 15, 0, 0),
            "window_end": datetime(2026, 5, 15, 0, 15),
            "total_count": 10,
            "crowd_level": "Calm",
            "colour": "Green",
            "vs_typical": "Typical",
            "fetched_at": datetime(2026, 5, 15, 0, 15),
        }
    ]

    inserted = pedestrian_live.replace_live_rows(connection, rows)

    assert inserted == 1
    assert connection.execute.call_count == 2
    truncate_statement = str(connection.execute.call_args_list[0].args[0])
    insert_statement = str(connection.execute.call_args_list[1].args[0])
    assert "TRUNCATE TABLE third_places.pedestrian_live" in truncate_statement
    assert "INSERT INTO third_places.pedestrian_live" in insert_statement
    assert connection.execute.call_args_list[1].args[1] == rows
