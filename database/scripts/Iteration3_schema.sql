DROP TABLE IF EXISTS third_places.pedestrian_live CASCADE;
DROP TABLE IF EXISTS third_places.pedestrian_hourly_avg CASCADE;
DROP TABLE IF EXISTS third_places.pedestrian_sensor CASCADE;


---- TABLE 1: third_places.pedestrian_sensor
 
CREATE TABLE third_places.pedestrian_sensor (
    sensor_id           INTEGER         PRIMARY KEY,
    sensor_description  TEXT            NOT NULL,
    sensor_name         VARCHAR(50)     NOT NULL,
    installation_date   DATE,
    notes               TEXT,
    location_type       VARCHAR(20),
    direction_1         VARCHAR(20),
    direction_2         VARCHAR(20),
    latitude            NUMERIC(10, 8)  NOT NULL,
    longitude           NUMERIC(11, 8)  NOT NULL,
    coords              GEOGRAPHY(POINT, 4326),
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE
);
 
CREATE INDEX IF NOT EXISTS idx_pedestrian_sensor_coords
    ON third_places.pedestrian_sensor USING GIST (coords);
 
select * from third_places.pedestrian_sensor;
----- TABLE 2: third_places.pedestrian_hourly_avg

CREATE TABLE third_places.pedestrian_hourly_avg (
    avg_id          SERIAL          PRIMARY KEY,
    sensor_id       INTEGER         NOT NULL REFERENCES third_places.pedestrian_sensor(sensor_id) ON DELETE CASCADE,
    day_of_week     SMALLINT        NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    hour_of_day     SMALLINT        NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
    avg_count       NUMERIC(8, 2)   NOT NULL,
    sample_count    INTEGER         NOT NULL,
    last_calculated TIMESTAMP       NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sensor_day_hour UNIQUE (sensor_id, day_of_week, hour_of_day)
);

CREATE INDEX IF NOT EXISTS idx_hourly_avg_lookup
    ON third_places.pedestrian_hourly_avg (sensor_id, day_of_week, hour_of_day);

-----  TABLE 3: third_places.pedestrian_live
CREATE TABLE third_places.pedestrian_live (
    sensor_id           INTEGER         PRIMARY KEY
                            REFERENCES third_places.pedestrian_sensor(sensor_id)
                            ON DELETE CASCADE,
    window_start        TIMESTAMP       NOT NULL,
    window_end          TIMESTAMP       NOT NULL,
    total_count         INTEGER         NOT NULL DEFAULT 0,
    crowd_level         VARCHAR(10)     NOT NULL
                            CHECK (crowd_level IN ('Calm', 'Moderate', 'Crowded', 'Stale')),
    colour              VARCHAR(10)     NOT NULL
                            CHECK (colour IN ('Green', 'Amber', 'Red', 'Grey')),
    vs_typical          VARCHAR(10)     NOT NULL DEFAULT 'Unknown'
                            CHECK (vs_typical IN ('Busier', 'Typical', 'Quieter', 'Unknown')),
    fetched_at          TIMESTAMP       NOT NULL DEFAULT NOW()
);

-----VIEW: third_places.pedestrian_live_summary


CREATE OR REPLACE VIEW third_places.pedestrian_live_summary AS
SELECT
    ps.sensor_id,
    ps.sensor_description,
    ps.sensor_name,
    ps.latitude,
    ps.longitude,
    COALESCE(pl.total_count, 0)         AS total_count,
    COALESCE(pl.crowd_level, 'Stale')   AS crowd_level,
    COALESCE(pl.colour, 'Grey')         AS colour,
    COALESCE(pl.vs_typical, 'Unknown')  AS vs_typical,
    pl.window_start,
    pl.window_end,
    pl.fetched_at
FROM third_places.pedestrian_sensor ps
LEFT JOIN third_places.pedestrian_live pl
    ON ps.sensor_id = pl.sensor_id
WHERE ps.is_active = TRUE;

--- verificiation
SELECT
    table_name,
    (SELECT COUNT(*) FROM information_schema.columns
     WHERE table_schema = 'third_places'
     AND table_name = t.table_name) AS column_count
FROM information_schema.tables t
WHERE table_schema = 'third_places'
  AND table_name IN (
      'pedestrian_sensor',
      'pedestrian_hourly_avg',
      'pedestrian_live'
  )
ORDER BY table_name;

----- staging tables
-- 2.1 Create staging table
-- ─────────────────────────
DROP TABLE IF EXISTS third_places.stg_sensor_locations CASCADE;
 
CREATE TABLE third_places.stg_sensor_locations (
    location_id        TEXT,
    sensor_description TEXT,
    sensor_name        TEXT,
    installation_date  TEXT,
    note               TEXT,
    location_type      TEXT,
    status             TEXT,
    direction_1        TEXT,
    direction_2        TEXT,
    latitude           TEXT,
    longitude          TEXT,
    location           TEXT
);

SELECT COUNT(*) AS staging_row_count FROM third_places.stg_sensor_locations;
SELECT * FROM third_places.stg_sensor_locations LIMIT 5;


--- insert to sensor table
INSERT INTO third_places.pedestrian_sensor (
    sensor_id,
    sensor_description,
    sensor_name,
    installation_date,
    notes,
    location_type,
    direction_1,
    direction_2,
    latitude,
    longitude,
    coords,
    is_active
)
SELECT DISTINCT ON (location_id::INTEGER)
    location_id::INTEGER,
    sensor_description,
    sensor_name,
    CASE
        WHEN installation_date ~ '^\d{2}-\d{2}-\d{4}$'
        THEN TO_DATE(installation_date, 'DD-MM-YYYY')
        ELSE NULL
    END,
    NULLIF(note, ''),
    NULLIF(location_type, ''),
    NULLIF(direction_1, ''),
    NULLIF(direction_2, ''),
    latitude::NUMERIC(10,8),
    longitude::NUMERIC(11,8),
    ST_SetSRID(
        ST_MakePoint(longitude::FLOAT, latitude::FLOAT),
        4326
    )::GEOGRAPHY,
    CASE WHEN status = 'A' THEN TRUE ELSE FALSE END
FROM third_places.stg_sensor_locations
WHERE location_id IS NOT NULL
  AND latitude IS NOT NULL
  AND longitude IS NOT NULL
ORDER BY location_id::INTEGER, installation_date DESC NULLS LAST
ON CONFLICT (sensor_id) DO UPDATE SET
    sensor_description = EXCLUDED.sensor_description,
    sensor_name        = EXCLUDED.sensor_name,
    notes              = EXCLUDED.notes,
    is_active          = EXCLUDED.is_active;

SELECT
    COUNT(*)                              AS total_sensors,
    COUNT(*) FILTER (WHERE is_active)     AS active_sensors,
    COUNT(*) FILTER (WHERE NOT is_active) AS inactive_sensors
FROM third_places.pedestrian_sensor;

DROP TABLE IF EXISTS third_places.stg_sensor_locations CASCADE;

---- historical stg table
DROP TABLE IF EXISTS third_places.stg_hourly_avg CASCADE;
 
CREATE TABLE third_places.stg_hourly_avg (
    sensor_id        TEXT,
    day_of_week      TEXT,
    hour_of_day      TEXT,
    avg_count        TEXT,
    sample_count     TEXT,
    last_calculated  TEXT
);

SELECT COUNT(*) AS staging_row_count FROM third_places.stg_hourly_avg;
SELECT * FROM third_places.stg_hourly_avg LIMIT 5;

INSERT INTO third_places.pedestrian_hourly_avg (
    sensor_id,
    day_of_week,
    hour_of_day,
    avg_count,
    sample_count,
    last_calculated
)
SELECT
    s.sensor_id::INTEGER,
    s.day_of_week::SMALLINT,
    s.hour_of_day::SMALLINT,
    s.avg_count::NUMERIC(8,2),
    s.sample_count::INTEGER,
    s.last_calculated::TIMESTAMP
FROM third_places.stg_hourly_avg s
INNER JOIN third_places.pedestrian_sensor ps
    ON ps.sensor_id = s.sensor_id::INTEGER
ON CONFLICT (sensor_id, day_of_week, hour_of_day) DO UPDATE SET
    avg_count        = EXCLUDED.avg_count,
    sample_count     = EXCLUDED.sample_count,
    last_calculated  = EXCLUDED.last_calculated;

--- verification 

SELECT
    COUNT(*)                        AS total_rows,
    COUNT(DISTINCT sensor_id)       AS unique_sensors,
    ROUND(AVG(avg_count), 2)        AS overall_avg_hourly,
    ROUND(AVG(avg_count / 4), 2)    AS overall_avg_15min,
    MIN(sample_count)               AS min_samples,
    MAX(sample_count)               AS max_samples
FROM third_places.pedestrian_hourly_avg;
 
-- Spot check one sensor across all day/hour slots
-- Replace 2 with any sensor_id from your pedestrian_sensor table
SELECT day_of_week, hour_of_day, avg_count, sample_count
FROM third_places.pedestrian_hourly_avg
WHERE sensor_id = 2
ORDER BY day_of_week, hour_of_day;

DROP TABLE IF EXISTS third_places.stg_hourly_avg CASCADE;


---- live data staging
DROP TABLE IF EXISTS third_places.stg_pedestrian_minute CASCADE;
 
CREATE TABLE third_places.stg_pedestrian_minute (
    location_id           TEXT,
    sensing_datetime      TEXT,
    sensing_date          TEXT,
    sensing_time          TEXT,
    direction_1           TEXT,
    direction_2           TEXT,
    total_of_directions   TEXT
);


SELECT COUNT(*) AS staging_row_count FROM third_places.stg_pedestrian_minute;
SELECT * FROM third_places.stg_pedestrian_minute LIMIT 5;


INSERT INTO third_places.pedestrian_live (
    sensor_id,
    window_start,
    window_end,
    total_count,
    crowd_level,
    colour,
    vs_typical,
    fetched_at
)
WITH aggregated AS (
    SELECT
        location_id::INTEGER                        AS sensor_id,
        MIN(sensing_datetime::TIMESTAMPTZ)          AS window_start,
        MAX(sensing_datetime::TIMESTAMPTZ)          AS window_end,
        SUM(total_of_directions::INTEGER)           AS total_count
    FROM third_places.stg_pedestrian_minute
    WHERE location_id         IS NOT NULL
      AND total_of_directions IS NOT NULL
    GROUP BY location_id::INTEGER
),
classified AS (
    SELECT
        a.sensor_id,
        a.window_start,
        a.window_end,
        a.total_count,
        -- Absolute crowd level — thresholds validated against 2-year distribution
        CASE
            WHEN a.total_count <= 40  THEN 'Calm'
            WHEN a.total_count <= 200 THEN 'Moderate'
            ELSE 'Crowded'
        END AS crowd_level,
        CASE
            WHEN a.total_count <= 40  THEN 'Green'
            WHEN a.total_count <= 200 THEN 'Amber'
            ELSE 'Red'
        END AS colour,
        -- Relative vs_typical signal
        -- avg_count is hourly so divide by 4 for 15-min equivalent
        CASE
            WHEN h.avg_count IS NULL
              OR h.sample_count < 10
            THEN 'Unknown'
            WHEN a.total_count > (h.avg_count / 4 * 1.3) THEN 'Busier'
            WHEN a.total_count < (h.avg_count / 4 * 0.7) THEN 'Quieter'
            ELSE 'Typical'
        END AS vs_typical
    FROM aggregated a
    -- Join historical avg for current Melbourne day of week and hour
    LEFT JOIN third_places.pedestrian_hourly_avg h
        ON  h.sensor_id   = a.sensor_id
        -- Convert PostgreSQL DOW (0=Sunday) to Python weekday (0=Monday)
        AND h.day_of_week = (
                EXTRACT(DOW FROM NOW() AT TIME ZONE 'Australia/Melbourne')::INTEGER + 6
            ) % 7
        AND h.hour_of_day = EXTRACT(
                HOUR FROM NOW() AT TIME ZONE 'Australia/Melbourne'
            )::INTEGER
    -- FK safety: only insert sensors that exist in master table
    INNER JOIN third_places.pedestrian_sensor ps
        ON ps.sensor_id = a.sensor_id
)
SELECT
    sensor_id,
    window_start,
    window_end,
    total_count,
    crowd_level,
    colour,
    vs_typical,
    NOW() AS fetched_at
FROM classified
ON CONFLICT (sensor_id) DO UPDATE SET
    window_start = EXCLUDED.window_start,
    window_end   = EXCLUDED.window_end,
    total_count  = EXCLUDED.total_count,
    crowd_level  = EXCLUDED.crowd_level,
    colour       = EXCLUDED.colour,
    vs_typical   = EXCLUDED.vs_typical,
    fetched_at   = EXCLUDED.fetched_at;



SELECT
    crowd_level,
    vs_typical,
    COUNT(*)                    AS sensor_count,
    MIN(total_count)            AS min_count,
    MAX(total_count)            AS max_count,
    ROUND(AVG(total_count), 1)  AS avg_count
FROM third_places.pedestrian_live
GROUP BY crowd_level, vs_typical
ORDER BY crowd_level, vs_typical;

SELECT
    sensor_id,
    sensor_description,
    latitude,
    longitude,
    total_count,
    crowd_level,
    colour,
    vs_typical,
    fetched_at
FROM third_places.pedestrian_live_summary
ORDER BY total_count DESC
LIMIT 10;

select * from third_places.pedestrian_hourly_avg;





SELECT
    width_bucket(
        ST_Distance(p.coords, ps.coords),
        0, 600, 6
    ) * 100 AS distance_bucket_m,
    COUNT(*) AS place_count
FROM third_places.place p
CROSS JOIN LATERAL (
    SELECT ps.coords
    FROM third_places.pedestrian_sensor ps
    WHERE ps.is_active = TRUE
    ORDER BY p.coords <-> ps.coords::geometry
    LIMIT 1
) ps
GROUP BY distance_bucket_m
ORDER BY distance_bucket_m;


CREATE MATERIALIZED VIEW third_places.my_place_sensor_map AS
SELECT DISTINCT ON (p.place_id)
    p.place_id,
    ps.sensor_id,
    ps.sensor_description,
    ROUND(ST_Distance(p.coords, ps.coords)::NUMERIC, 0) AS distance_m,
    CASE
        WHEN ST_DWithin(p.coords, ps.coords, 200) THEN 'exact'
        WHEN ST_DWithin(p.coords, ps.coords, 400) THEN 'nearby'
        ELSE NULL
    END AS proximity_label
FROM third_places.place p
CROSS JOIN third_places.pedestrian_sensor ps
WHERE ps.is_active = TRUE
  AND ST_DWithin(p.coords, ps.coords, 400)
ORDER BY p.place_id, ST_Distance(p.coords, ps.coords) ASC
WITH DATA;

CREATE INDEX ON third_places.my_place_sensor_map (place_id);

select * from third_places.my_place_sensor_map;

select * from third_places.pedestrian_sensor;

select * from third_places.pedestrian_live;

select * from third_places.public_event;

SELECT 
    ps.sensor_id,
    ps.sensor_description,
    ps.sensor_name,
    ps.is_active
FROM third_places.pedestrian_sensor ps
LEFT JOIN third_places.pedestrian_hourly_avg h 
    ON h.sensor_id = ps.sensor_id
WHERE h.sensor_id IS NULL
ORDER BY ps.sensor_id;

select * from third_places.locality;


-- Drop and recreate the materialised view
-- Only maps places to sensors that have historical data in pedestrian_hourly_avg

DROP MATERIALIZED VIEW IF EXISTS third_places.my_place_sensor_map;

CREATE MATERIALIZED VIEW third_places.my_place_sensor_map AS
SELECT DISTINCT ON (p.place_id)
    p.place_id,
    ps.sensor_id,
    ps.sensor_description,
    ROUND(ST_Distance(p.coords, ps.coords)::NUMERIC, 0) AS distance_m,
    CASE
        WHEN ST_DWithin(p.coords, ps.coords, 200) THEN 'exact'
        WHEN ST_DWithin(p.coords, ps.coords, 400) THEN 'nearby'
    END AS proximity_label
FROM third_places.place p
CROSS JOIN third_places.pedestrian_sensor ps
INNER JOIN (
    SELECT DISTINCT sensor_id 
    FROM third_places.pedestrian_hourly_avg
) h ON h.sensor_id = ps.sensor_id
WHERE ps.is_active = TRUE
  AND ST_DWithin(p.coords, ps.coords, 400)
ORDER BY p.place_id, ST_Distance(p.coords, ps.coords) ASC
WITH DATA;

CREATE INDEX ON third_places.my_place_sensor_map (place_id);

SELECT COUNT(*) AS mapped_places FROM third_places.my_place_sensor_map;