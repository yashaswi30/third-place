
import argparse
import os
from datetime import datetime, timezone

import pandas as pd
import requests
from sqlalchemy import create_engine, text


BASE_URL = "https://data.melbourne.vic.gov.au/api/explore/v2.1/catalog/datasets"

DATASETS = {
    "sensors": "pedestrian-counting-system-sensor-locations",
    "hourly": "pedestrian-counting-system-monthly-counts-per-hour",
    "realtime": "pedestrian-counting-system-past-hour-counts-per-minute",
}


def fetch_records(dataset_id, limit=100, where=None, order_by=None, max_records=None, max_offset=None):
    rows = []
    offset = 0

    while True:
        params = {"limit": limit, "offset": offset}
        if where:
            params["where"] = where
        if order_by:
            params["order_by"] = order_by

        url = f"{BASE_URL}/{dataset_id}/records"
        response = requests.get(url, params=params, timeout=60)
        response.raise_for_status()
        payload = response.json()
        batch = payload.get("results", [])
        rows.extend(batch)

        if not batch:
            break
        if max_records and len(rows) >= max_records:
            rows = rows[:max_records]
            break
        if offset + limit >= payload.get("total_count", 0):
            break
        if max_offset is not None and offset + limit >= max_offset:
            break

        offset += limit

    return pd.DataFrame(rows)


def normalize_location_column(df):
    if "location" not in df.columns:
        return df

    location = pd.json_normalize(df["location"]).rename(columns={"lat": "latitude_from_location", "lon": "longitude_from_location"})
    df = df.drop(columns=["location"]).reset_index(drop=True)
    return pd.concat([df, location], axis=1)


def clean_sensors(df):
    df = normalize_location_column(df)
    if df.empty:
        return df

    df["location_id"] = pd.to_numeric(df["location_id"], errors="coerce").astype("Int64")
    df["installation_date"] = pd.to_datetime(df["installation_date"], errors="coerce").dt.date
    df["latitude"] = pd.to_numeric(df.get("latitude", df.get("latitude_from_location")), errors="coerce")
    df["longitude"] = pd.to_numeric(df.get("longitude", df.get("longitude_from_location")), errors="coerce")
    df["is_active"] = df["status"].eq("A")
    df = df.drop_duplicates(subset=["location_id"], keep="last")

    columns = [
        "location_id", "sensor_name", "sensor_description", "installation_date",
        "location_type", "status", "is_active", "direction_1", "direction_2",
        "latitude", "longitude", "note"
    ]
    return df[[col for col in columns if col in df.columns]].sort_values("location_id")


def clean_hourly_counts(df):
    df = normalize_location_column(df)
    if df.empty:
        return df

    df["location_id"] = pd.to_numeric(df["location_id"], errors="coerce").astype("Int64")
    df["sensing_date"] = pd.to_datetime(df["sensing_date"], errors="coerce")
    df["hourday"] = pd.to_numeric(df["hourday"], errors="coerce").astype("Int64")
    df["pedestriancount"] = pd.to_numeric(df["pedestriancount"], errors="coerce").fillna(0).astype(int)
    df["direction_1"] = pd.to_numeric(df.get("direction_1"), errors="coerce").fillna(0).astype(int)
    df["direction_2"] = pd.to_numeric(df.get("direction_2"), errors="coerce").fillna(0).astype(int)
    df["weekday"] = df["sensing_date"].dt.dayofweek
    df["weekday_name"] = df["sensing_date"].dt.day_name()
    df["sensing_hour"] = pd.to_datetime(
        df["sensing_date"].dt.strftime("%Y-%m-%d") + " " + df["hourday"].astype(str).str.zfill(2) + ":00:00",
        errors="coerce",
    )
    df = df.drop_duplicates(subset=["location_id", "sensing_date", "hourday"], keep="last")

    columns = [
        "location_id", "sensor_name", "sensing_date", "hourday", "sensing_hour",
        "weekday", "weekday_name", "direction_1", "direction_2", "pedestriancount",
        "latitude_from_location", "longitude_from_location"
    ]
    return df[[col for col in columns if col in df.columns]].sort_values(["sensing_date", "hourday", "location_id"])


def clean_realtime_counts(df):
    if df.empty:
        return df

    df["location_id"] = pd.to_numeric(df["location_id"], errors="coerce").astype("Int64")
    df["sensing_datetime"] = pd.to_datetime(df["sensing_datetime"], errors="coerce", utc=True)
    df["sensing_date"] = pd.to_datetime(df["sensing_date"], errors="coerce").dt.date
    df["direction_1"] = pd.to_numeric(df.get("direction_1"), errors="coerce").fillna(0).astype(int)
    df["direction_2"] = pd.to_numeric(df.get("direction_2"), errors="coerce").fillna(0).astype(int)
    df["total_of_directions"] = pd.to_numeric(df.get("total_of_directions"), errors="coerce").fillna(df["direction_1"] + df["direction_2"]).astype(int)
    df = df.drop_duplicates(subset=["location_id", "sensing_datetime"], keep="last")

    columns = ["location_id", "sensing_datetime", "sensing_date", "sensing_time", "direction_1", "direction_2", "total_of_directions"]
    return df[[col for col in columns if col in df.columns]].sort_values(["sensing_datetime", "location_id"])


def build_realtime_heatmap(realtime_df, sensors_df):
    if realtime_df.empty:
        return realtime_df

    heatmap = realtime_df.groupby("location_id", as_index=False).agg(
        current_hour_count=("total_of_directions", "sum"),
        first_seen=("sensing_datetime", "min"),
        last_seen=("sensing_datetime", "max"),
        reading_minutes=("sensing_datetime", "nunique"),
    )
    heatmap["updated_at_utc"] = datetime.now(timezone.utc)
    heatmap = heatmap.merge(
        sensors_df[["location_id", "sensor_name", "sensor_description", "status", "latitude", "longitude"]],
        on="location_id",
        how="left",
    )
    return heatmap.sort_values("current_hour_count", ascending=False)


def build_historical_busyness(hourly_df, sensors_df):
    if hourly_df.empty:
        return hourly_df

    grouped = hourly_df.groupby(["location_id", "weekday", "weekday_name", "hourday"], as_index=False).agg(
        median_hour_count=("pedestriancount", "median"),
        average_hour_count=("pedestriancount", "mean"),
        p25_hour_count=("pedestriancount", lambda x: x.quantile(0.25)),
        p75_hour_count=("pedestriancount", lambda x: x.quantile(0.75)),
        sample_hours=("pedestriancount", "count"),
    )
    grouped["busyness_score"] = grouped.groupby("location_id")["median_hour_count"].transform(
        lambda x: (x / x.quantile(0.95) * 100).clip(upper=100) if x.quantile(0.95) > 0 else 0
    ).round(1)
    grouped["volatility_range"] = grouped["p75_hour_count"] - grouped["p25_hour_count"]
    grouped = grouped.merge(
        sensors_df[["location_id", "sensor_name", "sensor_description", "status", "latitude", "longitude"]],
        on="location_id",
        how="left",
    )
    return grouped.sort_values(["location_id", "weekday", "hourday"])


def write_to_rds(df, table_name, database_url, if_exists="append"):
    engine = create_engine(database_url)
    with engine.begin() as connection:
        df.to_sql(table_name, connection, if_exists=if_exists, index=False, method="multi", chunksize=1000)


def create_table_sql():
    return """
CREATE TABLE IF NOT EXISTS dim_pedestrian_sensor (
    location_id INTEGER PRIMARY KEY,
    sensor_name VARCHAR(100),
    sensor_description VARCHAR(255),
    installation_date DATE,
    location_type VARCHAR(50),
    status VARCHAR(10),
    is_active BOOLEAN,
    direction_1 VARCHAR(50),
    direction_2 VARCHAR(50),
    latitude DECIMAL(10, 7),
    longitude DECIMAL(10, 7),
    note TEXT
);

CREATE TABLE IF NOT EXISTS fact_realtime_pedestrian_minute (
    location_id INTEGER,
    sensing_datetime TIMESTAMP,
    sensing_date DATE,
    sensing_time VARCHAR(10),
    direction_1 INTEGER,
    direction_2 INTEGER,
    total_of_directions INTEGER,
    PRIMARY KEY (location_id, sensing_datetime)
);

CREATE TABLE IF NOT EXISTS agg_realtime_heatmap_hour (
    location_id INTEGER PRIMARY KEY,
    current_hour_count INTEGER,
    first_seen TIMESTAMP,
    last_seen TIMESTAMP,
    reading_minutes INTEGER,
    updated_at_utc TIMESTAMP,
    sensor_name VARCHAR(100),
    sensor_description VARCHAR(255),
    status VARCHAR(10),
    latitude DECIMAL(10, 7),
    longitude DECIMAL(10, 7)
);

CREATE TABLE IF NOT EXISTS fact_hourly_pedestrian_count (
    location_id INTEGER,
    sensing_date DATE,
    hourday INTEGER,
    sensing_hour TIMESTAMP,
    weekday INTEGER,
    weekday_name VARCHAR(20),
    direction_1 INTEGER,
    direction_2 INTEGER,
    pedestriancount INTEGER,
    PRIMARY KEY (location_id, sensing_date, hourday)
);

CREATE TABLE IF NOT EXISTS agg_historical_busyness_week_hour (
    location_id INTEGER,
    weekday INTEGER,
    weekday_name VARCHAR(20),
    hourday INTEGER,
    median_hour_count DECIMAL(12, 2),
    average_hour_count DECIMAL(12, 2),
    p25_hour_count DECIMAL(12, 2),
    p75_hour_count DECIMAL(12, 2),
    sample_hours INTEGER,
    busyness_score DECIMAL(5, 1),
    volatility_range DECIMAL(12, 2),
    sensor_name VARCHAR(100),
    sensor_description VARCHAR(255),
    status VARCHAR(10),
    latitude DECIMAL(10, 7),
    longitude DECIMAL(10, 7),
    PRIMARY KEY (location_id, weekday, hourday)
);
"""


def run_pipeline(output_dir, database_url=None, sample_hourly_records=None):
    os.makedirs(output_dir, exist_ok=True)

    sensors_raw = fetch_records(DATASETS["sensors"], limit=100)
    hourly_raw = fetch_records(DATASETS["hourly"], limit=100, max_records=sample_hourly_records)
    realtime_raw = fetch_records(DATASETS["realtime"], limit=100, order_by="sensing_datetime desc", max_records=10000, max_offset=10000)

    sensors = clean_sensors(sensors_raw)
    hourly = clean_hourly_counts(hourly_raw)
    realtime = clean_realtime_counts(realtime_raw)

    realtime_heatmap = build_realtime_heatmap(realtime, sensors)
    historical_busyness = build_historical_busyness(hourly, sensors)

    sensors.to_csv(os.path.join(output_dir, "dim_pedestrian_sensor.csv"), index=False, encoding="utf-8-sig")
    realtime.to_csv(os.path.join(output_dir, "fact_realtime_pedestrian_minute.csv"), index=False, encoding="utf-8-sig")
    realtime_heatmap.to_csv(os.path.join(output_dir, "agg_realtime_heatmap_hour.csv"), index=False, encoding="utf-8-sig")
    hourly.to_csv(os.path.join(output_dir, "fact_hourly_pedestrian_count.csv"), index=False, encoding="utf-8-sig")
    historical_busyness.to_csv(os.path.join(output_dir, "agg_historical_busyness_week_hour.csv"), index=False, encoding="utf-8-sig")

    with open(os.path.join(output_dir, "rds_schema.sql"), "w", encoding="utf-8") as file:
        file.write(create_table_sql())

    if database_url:
        engine = create_engine(database_url)
        with engine.begin() as connection:
            for statement in create_table_sql().split(";"):
                statement = statement.strip()
                if statement:
                    connection.execute(text(statement))

        write_to_rds(sensors, "dim_pedestrian_sensor", database_url, if_exists="replace")
        write_to_rds(realtime, "fact_realtime_pedestrian_minute", database_url, if_exists="append")
        write_to_rds(realtime_heatmap, "agg_realtime_heatmap_hour", database_url, if_exists="replace")
        write_to_rds(hourly, "fact_hourly_pedestrian_count", database_url, if_exists="append")
        write_to_rds(historical_busyness, "agg_historical_busyness_week_hour", database_url, if_exists="replace")

    return {
        "sensors": len(sensors),
        "hourly": len(hourly),
        "realtime": len(realtime),
        "realtime_heatmap": len(realtime_heatmap),
        "historical_busyness": len(historical_busyness),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", default="pedestrian_output")
    parser.add_argument("--database-url", default=os.getenv("DATABASE_URL"))
    parser.add_argument("--sample-hourly-records", type=int, default=None)
    args = parser.parse_args()

    result = run_pipeline(
        output_dir=args.output_dir,
        database_url=args.database_url,
        sample_hourly_records=args.sample_hourly_records,
    )
    print(result)


if __name__ == "__main__":
    main()
