-- Creating tables for Iteration 2

-- Creating tables for venues for booking


-- Venue_park Table
DROP TABLE IF EXISTS third_places.bookable_venue CASCADE;
 
CREATE TABLE third_places.bookable_venue (
    venue_id         SERIAL      PRIMARY KEY,
    locality_id      INT         NULL REFERENCES third_places.locality(locality_id),
    venue_name       VARCHAR     NOT NULL,
    area_sqm         NUMERIC(10,2) NULL,
    lat              NUMERIC(10,7) NULL,
    lng              NUMERIC(10,7) NULL,
    bookable         BOOLEAN     NOT NULL DEFAULT FALSE,
    event_allowed    BOOLEAN     NOT NULL DEFAULT FALSE,
    sport_allowed    BOOLEAN     NOT NULL DEFAULT FALSE,
    wedding_allowed  BOOLEAN     NOT NULL DEFAULT FALSE,
    training_allowed BOOLEAN     NOT NULL DEFAULT FALSE,
    promotion        BOOLEAN     NOT NULL DEFAULT FALSE,
    no_smoking       BOOLEAN     NOT NULL DEFAULT FALSE,
    dog_prohibited   BOOLEAN     NOT NULL DEFAULT FALSE,
    dog_off_leash    BOOLEAN     NOT NULL DEFAULT FALSE,
    coords           GEOMETRY(Point, 4326)
);
 
COMMENT ON TABLE third_places.bookable_venue IS 'Bookable public venues from City of Melbourne Open Data. 206 venues. Each row is one bookable space.';


-- staging venue data

DROP TABLE IF EXISTS third_places.stg_venue_hire CASCADE;
 
CREATE TABLE third_places.stg_venue_hire (
    geo_point       VARCHAR,
    geo_shape       VARCHAR,
    prop_id         VARCHAR,
    no_smoking      VARCHAR,
    level_1_na      VARCHAR,   
    addresspt1      VARCHAR,   
    event           VARCHAR,   
    full_name       VARCHAR,   
    addressp_1      VARCHAR,
    training        VARCHAR,
    dog_prohib      VARCHAR,
    dog_off_le      VARCHAR,
    venue_recn      VARCHAR,   
    addresspt_      VARCHAR,
    sport           VARCHAR,
    promotion       VARCHAR,
    bookable        VARCHAR,
    level_3_na      VARCHAR,   
    wedding         VARCHAR,
    roadseg_id      VARCHAR,
    sustainabi      VARCHAR,   
    level_2_na      VARCHAR    
);

COPY third_places.stg_venue_hire (
    geo_point, geo_shape, prop_id, no_smoking, level_1_na,
    addresspt1, event, full_name, addressp_1, training,
    dog_prohib, dog_off_le, venue_recn, addresspt_, sport,
    promotion, bookable, level_3_na, wedding, roadseg_id,
    sustainabi, level_2_na
)
FROM 'C:/Monash University/Fourth Semester/Industry Experience/Main Project/Datasets/venues-for-event-bookings.csv'
WITH (FORMAT csv, HEADER true, NULL '');

SELECT COUNT(*) AS total_rows FROM third_places.stg_venue_hire;
SELECT * FROM third_places.stg_venue_hire LIMIT 5;

INSERT INTO third_places.bookable_venue (
    venue_name,
    area_sqm,
    lat,
    lng,
    coords,
    bookable,
    event_allowed,
    sport_allowed,
    wedding_allowed,
    training_allowed,
    promotion,
    no_smoking,
    dog_prohibited,
    dog_off_leash
)
SELECT
    TRIM(s.full_name)                                        AS venue_name,
    NULLIF(TRIM(s.addresspt1), '')::numeric                  AS area_sqm,
    SPLIT_PART(s.geo_point, ', ', 1)::float                  AS lat,
    SPLIT_PART(s.geo_point, ', ', 2)::float                  AS lng,
    ST_SetSRID(
        ST_Point(
            SPLIT_PART(s.geo_point, ', ', 2)::float,
            SPLIT_PART(s.geo_point, ', ', 1)::float
        ), 4326
    )                                                        AS coords,
    CASE UPPER(TRIM(s.bookable))   WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.event))      WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.sport))      WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.wedding))    WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.training))   WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.promotion))  WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.no_smoking)) WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.dog_prohib)) WHEN 'Y' THEN TRUE ELSE FALSE END,
    CASE UPPER(TRIM(s.dog_off_le)) WHEN 'Y' THEN TRUE ELSE FALSE END
FROM third_places.stg_venue_hire s
WHERE TRIM(s.full_name) IS NOT NULL
  AND TRIM(s.full_name) != '';

UPDATE third_places.bookable_venue bv
SET locality_id = (
    SELECT l.locality_id
    FROM third_places.locality l
    WHERE ST_Within(bv.coords, l.boundary)
    LIMIT 1
);
 
SELECT
    COALESCE(l.locality_name, '*** UNMATCHED ***') AS suburb,
    COUNT(*) AS venue_count
FROM third_places.bookable_venue bv
LEFT JOIN third_places.locality l ON l.locality_id = bv.locality_id
GROUP BY l.locality_name
ORDER BY venue_count DESC;


CREATE INDEX idx_bookable_venue_coords    ON third_places.bookable_venue USING GIST (coords);
CREATE INDEX idx_bookable_venue_locality  ON third_places.bookable_venue (locality_id);
CREATE INDEX idx_bookable_venue_event     ON third_places.bookable_venue (event_allowed);
CREATE INDEX idx_bookable_venue_bookable  ON third_places.bookable_venue (bookable);


select * from third_places.bookable_venue;

-- mood_tag table

DROP TABLE IF EXISTS third_places.mood_tag CASCADE;

CREATE TABLE third_places.mood_tag (
    mood_id    SERIAL  PRIMARY KEY,
    mood_name  VARCHAR NOT NULL UNIQUE
);

COMMENT ON TABLE third_places.mood_tag IS 'Predefined mood descriptors seeded at deployment. Not user-created — vocabulary is controlled.';

INSERT INTO third_places.mood_tag (mood_name) VALUES
    ('Lively'),
    ('Quiet'),
    ('Cosy'),
    ('Studious'),
    ('Outdoorsy'),
    ('Social'),
    ('Creative'),
    ('Relaxed')
ON CONFLICT (mood_name) DO NOTHING;

SELECT * FROM third_places.mood_tag;
select * from third_places.category;

-- place mood table

DROP TABLE IF EXISTS third_places.place_mood CASCADE;
 
CREATE TABLE third_places.place_mood (
    place_mood_id SERIAL  PRIMARY KEY,
    place_id      VARCHAR NOT NULL
                          REFERENCES third_places.place(place_id)
                          ON DELETE CASCADE,
    mood_id       INT     NOT NULL
                          REFERENCES third_places.mood_tag(mood_id)
                          ON DELETE CASCADE,
    vote_count    INT     NOT NULL DEFAULT 0
                          CHECK (vote_count >= 0),
    UNIQUE (place_id, mood_id)
);
 
COMMENT ON TABLE  third_places.place_mood            IS 'Running vote count per mood per place. Fully anonymous — no user tracking.';
COMMENT ON COLUMN third_places.place_mood.vote_count IS 'Incremented each time a user taps a mood tag. Never decremented.';
 
CREATE INDEX idx_place_mood_place ON third_places.place_mood (place_id);
CREATE INDEX idx_place_mood_mood  ON third_places.place_mood (mood_id);

INSERT INTO third_places.place_mood (place_id, mood_id, vote_count)
SELECT
    p.place_id,
    mt.mood_id,
    1 AS vote_count
FROM third_places.place p
JOIN third_places.category c ON c.category_id = p.category_id
JOIN third_places.mood_tag mt ON mt.mood_name = CASE c.category_name
    WHEN 'cafe'            THEN 'Cosy'
    WHEN 'restaurant'      THEN 'Social'
    WHEN 'bar'             THEN 'Lively'
    WHEN 'fast_food'       THEN 'Social'
    WHEN 'bakery'          THEN 'Cosy'
    WHEN 'night_club'      THEN 'Lively'
    WHEN 'entertainment'   THEN 'Lively'
    WHEN 'hotel'           THEN 'Relaxed'
    WHEN 'park'            THEN 'Outdoorsy'
    WHEN 'playground'      THEN 'Outdoorsy'
    WHEN 'recreation'      THEN 'Outdoorsy'
    WHEN 'event_venue'     THEN 'Social'
    WHEN 'landmark'        THEN 'Outdoorsy'
    WHEN 'museum'          THEN 'Studious'
    WHEN 'library'         THEN 'Quiet'
    WHEN 'education'       THEN 'Studious'
    WHEN 'religious_place' THEN 'Quiet'
    WHEN 'government'      THEN 'Quiet'
    WHEN 'other'           THEN 'Relaxed'
    WHEN 'shopping'        THEN 'Social'
    ELSE NULL
END
WHERE p.category_id IS NOT NULL
ON CONFLICT (place_id, mood_id) DO NOTHING;

select * from third_places.place_mood;

-- Community event table.

DROP TABLE IF EXISTS third_places.community_event CASCADE;
 
CREATE TABLE third_places.community_event (
    event_id         SERIAL    PRIMARY KEY,
    venue_id          INT       NULL REFERENCES third_places.bookable_venue(venue_id) ON DELETE SET NULL,
    place_id         VARCHAR   NULL REFERENCES third_places.place(place_id) ON DELETE SET NULL,
    locality_id      INT       NOT NULL REFERENCES third_places.locality(locality_id),
    event_title      VARCHAR   NOT NULL,
    event_desc       TEXT      NULL,
    event_start_time TIMESTAMP NOT NULL,
    event_end_time   TIMESTAMP NOT NULL,
    event_status     VARCHAR   NOT NULL DEFAULT 'active',
    created_at       TIMESTAMP NOT NULL DEFAULT NOW(),
    -- At least one venue reference must exist
    CONSTRAINT chk_venue_reference CHECK (venue_id IS NOT NULL OR place_id IS NOT NULL),
    -- End time must be after start time
    CONSTRAINT chk_event_times CHECK (event_end_time > event_start_time),
    -- Valid status values
    CONSTRAINT chk_event_status CHECK (event_status IN ('active', 'cancelled', 'completed'))
);
 
CREATE INDEX idx_community_event_place    ON third_places.community_event (place_id);
CREATE INDEX idx_community_event_zone     ON third_places.community_event (venue_id);
CREATE INDEX idx_community_event_locality ON third_places.community_event (locality_id);
 
SELECT * FROM third_places.community_event;

ALTER TABLE third_places.bookable_venue 
    RENAME COLUMN venue_id TO book_venue_id;

ALTER TABLE third_places.community_event
    RENAME COLUMN venue_id TO book_venue_id;

-- Public events tables


-- venue for public events

DROP TABLE IF EXISTS third_places.ef_venue CASCADE;
 
CREATE TABLE third_places.ef_venue (
    venue_id      SERIAL        PRIMARY KEY,
    locality_id   INT           NULL
                                REFERENCES third_places.locality(locality_id)
                                ON DELETE SET NULL,
    venue_name    VARCHAR       NOT NULL,
    venue_address VARCHAR       NULL,
    venue_lat           NUMERIC(10,7) NULL,
    venue_lng           NUMERIC(10,7) NULL,
    UNIQUE (venue_name, venue_address)
);
 
COMMENT ON TABLE  third_places.ef_venue             IS 'Venues extracted from Eventfinda events. Deduplicated by coordinate proximity in pipeline.';
COMMENT ON COLUMN third_places.ef_venue.locality_id IS 'Resolved by pipeline using ST_Within against locality boundary polygons.';
 
CREATE INDEX idx_ef_venue_locality ON third_places.ef_venue (locality_id);
 
SELECT * FROM third_places.ef_venue;
TRUNCATE TABLE third_places.ef_venue CASCADE;


-- public event
DROP TABLE IF EXISTS third_places.event_session CASCADE;
DROP TABLE IF EXISTS third_places.place_venue_map CASCADE;
DROP TABLE IF EXISTS third_places.public_event CASCADE;

CREATE TABLE third_places.public_event (
    pub_event_id               SERIAL        PRIMARY KEY,
    ef_event_id      INT           NOT NULL UNIQUE,
    venue_id         INT           NULL
                                   REFERENCES third_places.ef_venue(venue_id)
                                   ON DELETE SET NULL,
    category_name    VARCHAR       NULL,
    sub_category_name VARCHAR      NULL,
    name             VARCHAR       NOT NULL,
    url              TEXT          NULL,
    description      TEXT          NULL,
    datetime_summary VARCHAR       NULL,
    is_free          BOOLEAN       NOT NULL DEFAULT FALSE,
    price_min        NUMERIC(10,2) NULL,
    price_max        NUMERIC(10,2) NULL,
    is_cancelled     BOOLEAN       NOT NULL DEFAULT FALSE,
    is_sold_out      BOOLEAN       NOT NULL DEFAULT FALSE,
    restrictions     VARCHAR       NULL,
    image_url        TEXT          NULL,
    venue_name		 VARCHAR       null,
    ingested_at      TIMESTAMP     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE  third_places.public_event             IS 'Public events from Eventfinda. id is internal PK, ef_event_id is Eventfinda ID.';
COMMENT ON COLUMN third_places.public_event.pub_event_id          IS 'Internal SERIAL PK — independent of Eventfinda.';
COMMENT ON COLUMN third_places.public_event.ef_event_id IS 'Eventfinda event ID. Unique but not PK — used for upsert deduplication.';

CREATE INDEX idx_public_event_ef_event_id ON third_places.public_event (ef_event_id);
CREATE INDEX idx_public_event_venue       ON third_places.public_event (venue_id);
CREATE INDEX idx_public_event_category    ON third_places.public_event (category_name);
CREATE INDEX idx_public_event_sub_cat     ON third_places.public_event (sub_category_name);


select * from third_places.public_event;

ALTER TABLE third_places.public_event
    ALTER COLUMN ingested_at TYPE VARCHAR;

ALTER TABLE third_places.public_event
    ALTER COLUMN ingested_at TYPE TIMESTAMP
        USING TO_TIMESTAMP(ingested_at, 'DD-MM-YYYY HH24.MI');

ALTER TABLE third_places.public_event
    DROP COLUMN venue_name;

UPDATE third_places.public_event pe
SET venue_id = ev.venue_id
FROM third_places.ef_venue ev
WHERE LOWER(ev.venue_name) = LOWER(pe.venue_name);
-- Event Session Table
-- Recreate event_session with ef_event_id as FK
DROP TABLE IF EXISTS third_places.event_session CASCADE;

CREATE TABLE third_places.event_session (
    session_id    SERIAL    PRIMARY KEY,
    ef_event_id   INT       NOT NULL
                            REFERENCES third_places.public_event(ef_event_id)
                            ON DELETE CASCADE,
    session_start TIMESTAMP NULL,
    session_end   TIMESTAMP NULL
);

CREATE INDEX idx_event_session_ef_event ON third_places.event_session (ef_event_id);
CREATE INDEX idx_event_session_start    ON third_places.event_session (session_start);

select * from third_places.event_session;

ALTER TABLE third_places.event_session
    ALTER COLUMN session_start TYPE VARCHAR,
    ALTER COLUMN session_end   TYPE VARCHAR;

ALTER TABLE third_places.event_session
    ALTER COLUMN session_start TYPE TIMESTAMP
        USING TO_TIMESTAMP(session_start, 'DD-MM-YYYY HH24.MI'),
    ALTER COLUMN session_end TYPE TIMESTAMP
        USING TO_TIMESTAMP(session_end, 'DD-MM-YYYY HH24.MI');


SELECT COUNT(*) FROM third_places.event_session;
SELECT * FROM third_places.event_session LIMIT 5;
-- place venue map - its a bridge table to find the venues that are also in the place table.

CREATE TABLE third_places.place_venue_map (
    map_id       SERIAL    PRIMARY KEY,
    place_id     VARCHAR   NOT NULL
                           REFERENCES third_places.place(place_id)
                           ON DELETE CASCADE,
    venue_id     INT       NOT NULL
                           REFERENCES third_places.ef_venue(venue_id)
                           ON DELETE CASCADE,
    distance_m   NUMERIC(6,1) NULL,
    match_method VARCHAR   NOT NULL DEFAULT 'coordinate',
    created_at   TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (place_id, venue_id)
);

COMMENT ON TABLE third_places.place_venue_map IS 'Bridge table linking third places to Eventfinda venues by 50m coordinate proximity.';

CREATE INDEX idx_place_venue_map_place ON third_places.place_venue_map (place_id);
CREATE INDEX idx_place_venue_map_venue ON third_places.place_venue_map (venue_id);

SELECT * FROM third_places.place_venue_map;


-- Total votes per mood
SELECT
    mt.mood_name,
    COUNT(pm.place_mood_id) AS place_count,
    SUM(pm.vote_count)      AS total_votes
FROM third_places.mood_tag mt
LEFT JOIN third_places.place_mood pm ON pm.mood_id = mt.mood_id
GROUP BY mt.mood_name
ORDER BY total_votes DESC;


SELECT
    p.place_name,
    mt.mood_name,
    pm.vote_count,
    l.locality_name AS suburb,
    c.category_name AS category
FROM third_places.place_mood pm
JOIN third_places.place    p  ON p.place_id   = pm.place_id
JOIN third_places.mood_tag mt ON mt.mood_id   = pm.mood_id
JOIN third_places.locality l  ON l.locality_id = p.locality_id
JOIN third_places.category c  ON c.category_id = p.category_id
ORDER BY pm.vote_count DESC, p.place_name;

select * from third_places.place;