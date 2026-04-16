-- Initial Setup

CREATE SCHEMA IF NOT EXISTS third_places;

-- PostGIS
CREATE EXTENSION IF NOT EXISTS postgis;

-- Creating Lookup tables

-- Municipality
DROP TABLE IF EXISTS third_places.municipality CASCADE;
 
CREATE TABLE third_places.municipality (
    municipality_id SERIAL       PRIMARY KEY,
    name            VARCHAR NOT NULL UNIQUE
);
 
INSERT INTO third_places.municipality (name)
VALUES ('City of Melbourne');
 
SELECT * FROM third_places.municipality;

-- theme table
DROP TABLE IF EXISTS third_places.theme CASCADE;
 
CREATE TABLE third_places.theme (
    theme_id SERIAL       PRIMARY KEY,
    theme_name     VARCHAR NOT NULL UNIQUE
);
 
INSERT INTO third_places.theme (theme_name) VALUES
    ('Cafes and Restaurants'),
    ('Entertainment'),
    ('Leisure/Recreation'),
    ('Place Of Assembly'),
    ('Place of Worship'),
    ('Community Use');
 
SELECT * FROM third_places.theme;

-- category

DROP TABLE IF EXISTS third_places.category CASCADE;
 
CREATE TABLE third_places.category (
    category_id SERIAL       PRIMARY KEY,
    theme_id    INT          NOT NULL REFERENCES third_places.theme(theme_id),
    category_name        VARCHAR NOT NULL UNIQUE
);
 
INSERT INTO third_places.category (theme_id, category_name) VALUES
    (1, 'cafe'),
    (1, 'restaurant'),
    (1, 'bar'),
    (1, 'fast_food'),
    (1, 'bakery'),
    (1, 'night_club'),
    (2, 'entertainment'),
    (2, 'hotel'),
    (3, 'park'),
    (3, 'playground'),
    (3, 'recreation'),
    (3, 'event_venue'),
    (3, 'landmark'),
    (4, 'museum'),
    (4, 'library'),
    (4, 'education'),
    (5, 'religious_place'),
    (6, 'government'),
    (6, 'other'),
    (6, 'shopping');


SELECT * FROM third_places.category;

SELECT c.category_id, t.theme_name AS theme, c.category_name AS category
FROM third_places.category c
JOIN third_places.theme t ON t.theme_id = c.theme_id
ORDER BY t.theme_name, c.category_name;

-- business status
DROP TABLE IF EXISTS third_places.business_status CASCADE;
 
CREATE TABLE third_places.business_status (
    status_id SERIAL      PRIMARY KEY,
    status      VARCHAR NOT NULL UNIQUE
);
 
INSERT INTO third_places.business_status (status) VALUES
    ('OPERATIONAL'),
    ('CLOSED_TEMPORARILY');
 
SELECT * FROM third_places.business_status;


-- loading postcode dataset

DROP TABLE IF EXISTS third_places.stg_postcodes CASCADE;
 
CREATE TABLE third_places.stg_postcodes (
    geo_point   VARCHAR,
    geo_shape   VARCHAR,
    local_name VARCHAR,
    municipality VARCHAR,
    postcode    VARCHAR	
);
 
COPY third_places.stg_postcodes (geo_point, geo_shape, local_name, municipality, postcode)
FROM 'C:/Monash University/Fourth Semester/Industry Experience/Main Project/Datasets/postcodes.csv'
WITH (FORMAT csv, HEADER true, NULL '');
 
SELECT * FROM third_places.stg_postcodes;

DROP TABLE IF EXISTS third_places.locality CASCADE;
 
CREATE TABLE third_places.locality (
    locality_id     SERIAL       PRIMARY KEY,
    municipality_id INT          NOT NULL REFERENCES third_places.municipality(municipality_id),
    locality_name   VARCHAR NOT NULL,
    postcode        VARCHAR   NOT NULL,
    centroid        GEOMETRY(Point, 4326),
    boundary        GEOMETRY(MultiPolygon, 4326),
    UNIQUE (locality_name, postcode)
);
 
-- Insert from staging — parse geo_point string and GeoJSON shape
INSERT INTO third_places.locality (municipality_id, locality_name, postcode, centroid, boundary)
SELECT
    m.municipality_id,
    s.local_name,
    s.postcode,
    ST_SetSRID(
        ST_Point(
            SPLIT_PART(s.geo_point, ', ', 2)::float,
            SPLIT_PART(s.geo_point, ', ', 1)::float
        ), 4326
    ) AS centroid,
    ST_SetSRID(
        ST_GeomFromGeoJSON(s.geo_shape),
        4326
    ) AS boundary
FROM third_places.stg_postcodes s
JOIN third_places.municipality m ON m.name = s.municipality;
 
-- Spatial indexes — critical for ST_Within queries
CREATE INDEX idx_locality_boundary ON third_places.locality USING GIST (boundary);
CREATE INDEX idx_locality_centroid  ON third_places.locality USING GIST (centroid);
 
SELECT locality_id, locality_name, postcode,
       ST_AsText(centroid) AS centroid_wkt
FROM third_places.locality
ORDER BY locality_name;


-- Third Place Table
DROP TABLE IF EXISTS third_places.stg_place CASCADE;
CREATE TABLE third_places.stg_place (
    original_name       VARCHAR,
    theme               VARCHAR,
    sub_theme           VARCHAR,   
    category            VARCHAR,
    place_id            VARCHAR,
    formatted_address   VARCHAR,
    google_maps_url     VARCHAR,
    business_status     VARCHAR,
    original_lat        VARCHAR,
    original_lng        VARCHAR,
    rating              VARCHAR,
    total_reviews       VARCHAR,
    phone               VARCHAR,
    website             VARCHAR,
    description         VARCHAR,
    opening_hours       VARCHAR,         
    hours_mon           VARCHAR,
    hours_tue           VARCHAR,
    hours_wed           VARCHAR,
    hours_thu           VARCHAR,
    hours_fri           VARCHAR,
    hours_sat           VARCHAR,
    hours_sun           VARCHAR,
    first_photo_ref     VARCHAR
);
 
-- COPY column list matches CSV order exactly (24 columns)
COPY third_places.stg_place (
    original_name, theme, sub_theme, category, place_id,
    formatted_address, google_maps_url, business_status,
    original_lat, original_lng, rating, total_reviews,
    phone, website, description, opening_hours,
    hours_mon, hours_tue, hours_wed, hours_thu,
    hours_fri, hours_sat, hours_sun, first_photo_ref
)
FROM 'C:/Monash University/Fourth Semester/Industry Experience/Main Project/Datasets/cleaned_third_place.csv'
WITH (FORMAT csv, HEADER true, NULL '');
 
SELECT COUNT(*) FROM third_places.stg_place;
SELECT * FROM third_places.stg_place LIMIT 5;

-- Final place table
DROP TABLE IF EXISTS third_places.place CASCADE;
 
CREATE TABLE third_places.place (
    original_name       VARCHAR,
    theme               VARCHAR,
    sub_theme           VARCHAR,
    category            VARCHAR,
    place_id            VARCHAR PRIMARY KEY,
    formatted_address   VARCHAR,
    google_maps_url     VARCHAR,
    business_status     VARCHAR,
    original_lat        VARCHAR,
    original_lng        VARCHAR,
    rating              VARCHAR,
    total_reviews       VARCHAR,
    phone               VARCHAR,
    website             VARCHAR,
    description         VARCHAR,
    opening_hours       VARCHAR,
    hours_mon           VARCHAR,
    hours_tue           VARCHAR,
    hours_wed           VARCHAR,
    hours_thu           VARCHAR,
    hours_fri           VARCHAR,
    hours_sat           VARCHAR,
    hours_sun           VARCHAR,
    first_photo_ref     VARCHAR
);


INSERT INTO third_places.place
SELECT * FROM third_places.stg_place;


ALTER TABLE third_places.place
    ADD COLUMN locality_id  INT REFERENCES third_places.locality(locality_id),
    ADD COLUMN category_id  INT REFERENCES third_places.category(category_id),
    ADD COLUMN status_id    INT REFERENCES third_places.business_status(status_id),
    ADD COLUMN coords       GEOMETRY(Point, 4326);


select * from third_places.place;


UPDATE third_places.place p
SET category_id = c.category_id
FROM third_places.category c
WHERE c.category_name = p.category;

UPDATE third_places.place p
SET status_id = bs.status_id
FROM third_places.business_status bs
WHERE bs.status = p.business_status;

UPDATE third_places.place
SET coords = ST_SetSRID(
    ST_Point(original_lng::float, original_lat::float),
    4326
);

UPDATE third_places.place p
SET locality_id = (
    SELECT l.locality_id
    FROM third_places.locality l
    WHERE ST_Within(p.coords, l.boundary)
    LIMIT 1
);


SELECT
    COALESCE(l.locality_name, '*** UNMATCHED ***') AS suburb,
    COUNT(*) AS place_count
FROM third_places.place p
LEFT JOIN third_places.locality l ON l.locality_id = p.locality_id
GROUP BY l.locality_name
ORDER BY place_count DESC;

ALTER TABLE third_places.place RENAME COLUMN original_name      TO place_name;
ALTER TABLE third_places.place RENAME COLUMN formatted_address   TO place_address;
ALTER TABLE third_places.place RENAME COLUMN google_maps_url     TO place_google_maps_url;
ALTER TABLE third_places.place RENAME COLUMN original_lat        TO place_lat;
ALTER TABLE third_places.place RENAME COLUMN original_lng        TO place_lng;
ALTER TABLE third_places.place RENAME COLUMN rating              TO place_rating;
ALTER TABLE third_places.place RENAME COLUMN total_reviews       TO place_total_reviews;
ALTER TABLE third_places.place RENAME COLUMN phone               TO place_phone;
ALTER TABLE third_places.place RENAME COLUMN website             TO place_website;
ALTER TABLE third_places.place RENAME COLUMN description         TO place_description;
ALTER TABLE third_places.place RENAME COLUMN hours_mon           TO place_hours_mon;
ALTER TABLE third_places.place RENAME COLUMN hours_tue           TO place_hours_tue;
ALTER TABLE third_places.place RENAME COLUMN hours_wed           TO place_hours_wed;
ALTER TABLE third_places.place RENAME COLUMN hours_thu           TO place_hours_thu;
ALTER TABLE third_places.place RENAME COLUMN hours_fri           TO place_hours_fri;
ALTER TABLE third_places.place RENAME COLUMN hours_sat           TO place_hours_sat;
ALTER TABLE third_places.place RENAME COLUMN hours_sun           TO place_hours_sun;
ALTER TABLE third_places.place RENAME COLUMN first_photo_ref     TO place_first_photo_ref;

select * from third_places.place;
select * from third_places.category;

ALTER TABLE third_places.place
    DROP COLUMN IF EXISTS theme,
    DROP COLUMN IF EXISTS sub_theme,
    DROP COLUMN IF EXISTS category,
    DROP COLUMN IF EXISTS business_status,
    DROP COLUMN IF EXISTS opening_hours;

CREATE INDEX idx_place_coords   ON third_places.place USING GIST (coords);
CREATE INDEX idx_place_locality ON third_places.place (locality_id);
CREATE INDEX idx_place_category ON third_places.place (category_id);
CREATE INDEX idx_place_status   ON third_places.place (status_id);



-- inspection 
SELECT COUNT(*) AS total_places FROM third_places.place;


SELECT
    p.place_id,
    p.place_name,
    p.place_lat,
    p.place_lng,
    l.locality_name  AS suburb,
    c.category_name  AS category,
    bs.status        AS status
FROM third_places.place p
LEFT JOIN third_places.locality        l  ON l.locality_id  = p.locality_id
LEFT JOIN third_places.category        c  ON c.category_id  = p.category_id
LEFT JOIN third_places.business_status bs ON bs.status_id   = p.status_id
LIMIT 10;

select * from third_places.locality;


-- Amentiy Tables

-- street furniture
DROP TABLE IF EXISTS third_places.stg_street_furniture CASCADE;

CREATE TABLE third_places.stg_street_furniture (
    gis_id              VARCHAR,
    description         VARCHAR,
    asset_type          VARCHAR,
    model_no            VARCHAR,
    model_descr         VARCHAR,
    location_desc       VARCHAR,
    condition_rating    VARCHAR,
    coordinatelocation  VARCHAR
);


COPY third_places.stg_street_furniture (
    gis_id, description, asset_type, model_no,
    model_descr, location_desc, condition_rating, coordinatelocation
)
FROM 'C:\Monash University\Fourth Semester\Industry Experience\Main Project\Datasets\cleaned_street_furniture.csv'
WITH (FORMAT csv, HEADER true, NULL '');

SELECT * FROM third_places.stg_street_furniture LIMIT 5;

-- furniture model table
DROP TABLE IF EXISTS third_places.furniture_model CASCADE;

CREATE TABLE third_places.furniture_model (
    model_id    SERIAL      PRIMARY KEY,
    model_no    VARCHAR,
    model_descr VARCHAR
);


INSERT INTO third_places.furniture_model (model_no, model_descr)
SELECT DISTINCT ON (model_no)
    NULLIF(model_no, ''),
    NULLIF(model_descr, '')
FROM third_places.stg_street_furniture
WHERE model_no IS NOT NULL
  AND model_no != ''
ORDER BY model_no, LENGTH(COALESCE(model_descr, '')) DESC;

SELECT * FROM third_places.furniture_model ORDER BY model_no LIMIT 10;

DROP TABLE IF EXISTS third_places.street_furniture CASCADE;

CREATE TABLE third_places.street_furniture (
    gis_id           INT         PRIMARY KEY,
    model_id         INT         REFERENCES third_places.furniture_model(model_id),
    locality_id      INT         REFERENCES third_places.locality(locality_id),
    asset_type       VARCHAR     NOT NULL,
    location_desc    VARCHAR,
    condition_rating NUMERIC(3,2),
    coords           GEOMETRY(Point, 4326)
);

INSERT INTO third_places.street_furniture (
    gis_id, asset_type, location_desc, condition_rating
)
SELECT
    gis_id::int,
    asset_type,
    NULLIF(location_desc, ''),
    NULLIF(condition_rating, '')::numeric
FROM third_places.stg_street_furniture;

SELECT count(*) FROM third_places.street_furniture;

UPDATE third_places.street_furniture
SET model_id = fm.model_id
FROM third_places.furniture_model fm,
     third_places.stg_street_furniture stg
WHERE stg.gis_id::int = third_places.street_furniture.gis_id
  AND stg.model_no    = fm.model_no;

SELECT COUNT(*) AS missing_model FROM third_places.street_furniture WHERE model_id IS NULL;


UPDATE third_places.street_furniture sf
SET coords = ST_SetSRID(
    ST_Point(
        SPLIT_PART(stg.coordinatelocation, ', ', 2)::float,  -- longitude
        SPLIT_PART(stg.coordinatelocation, ', ', 1)::float   -- latitude
    ), 4326
)
FROM third_places.stg_street_furniture stg
WHERE stg.gis_id::int = sf.gis_id;

UPDATE third_places.street_furniture sf
SET locality_id = (
    SELECT l.locality_id
    FROM third_places.locality l
    WHERE ST_Within(sf.coords, l.boundary)
    LIMIT 1
);

SELECT
    COALESCE(l.locality_name, '*** UNMATCHED ***') AS suburb,
    COUNT(*) AS item_count
FROM third_places.street_furniture sf
LEFT JOIN third_places.locality l ON l.locality_id = sf.locality_id
GROUP BY l.locality_name
ORDER BY item_count DESC;

CREATE INDEX idx_sf_coords   ON third_places.street_furniture USING GIST (coords);
CREATE INDEX idx_sf_locality ON third_places.street_furniture (locality_id);
CREATE INDEX idx_sf_model    ON third_places.street_furniture (model_id);
CREATE INDEX idx_sf_asset    ON third_places.street_furniture (asset_type);

SELECT asset_type, COUNT(*) AS count
FROM third_places.street_furniture
GROUP BY asset_type
ORDER BY count DESC;

SELECT
    sf.gis_id,
    sf.asset_type,
    fm.model_no,
    fm.model_descr,
    sf.condition_rating,
    sf.location_desc,
    l.locality_name AS suburb
FROM third_places.street_furniture sf
LEFT JOIN third_places.furniture_model fm ON fm.model_id   = sf.model_id
LEFT JOIN third_places.locality        l  ON l.locality_id = sf.locality_id
LIMIT 10;

-- Toilets

DROP TABLE IF EXISTS third_places.stg_public_toilet CASCADE;
 
CREATE TABLE third_places.stg_public_toilet (
    female      VARCHAR,
    male        VARCHAR,
    wheelchair  VARCHAR,
    baby_facil  VARCHAR,
    lat         VARCHAR,
    lon         VARCHAR,
    location    VARCHAR,
    address     VARCHAR,
    other_info  VARCHAR
);

COPY third_places.stg_public_toilet (
    female, male, wheelchair, baby_facil,
    lat, lon, location, address, other_info
)
FROM 'C:\Monash University\Fourth Semester\Industry Experience\Main Project\Datasets\cleaned_public_toilets.csv'
WITH (FORMAT csv, HEADER true, NULL '');

-- public toilet final
DROP TABLE IF EXISTS third_places.public_toilet CASCADE;
 
CREATE TABLE third_places.public_toilet (
    toilet_id   SERIAL  PRIMARY KEY,
    locality_id INT     REFERENCES third_places.locality(locality_id),
    female      BOOLEAN,
    male        BOOLEAN,
    wheelchair  BOOLEAN,
    baby_facil  BOOLEAN,
    address     VARCHAR,
    other_info  VARCHAR,
    coords      GEOMETRY(Point, 4326)
);

INSERT INTO third_places.public_toilet (
    female, male, wheelchair, baby_facil, address, other_info
)
SELECT
    CASE female     WHEN 'yes' THEN true WHEN 'no' THEN false ELSE NULL END,
    CASE male       WHEN 'yes' THEN true WHEN 'no' THEN false ELSE NULL END,
    CASE wheelchair WHEN 'yes' THEN true WHEN 'no' THEN false ELSE NULL END,
    CASE baby_facil WHEN 'yes' THEN true WHEN 'no' THEN false ELSE NULL END,
    NULLIF(address, ''),
    NULLIF(other_info, '')
FROM third_places.stg_public_toilet;

SELECT * FROM third_places.public_toilet;

UPDATE third_places.public_toilet pt
SET coords = ST_SetSRID(
    ST_Point(stg.lon::float, stg.lat::float), 4326
)
FROM (
    SELECT *, ROW_NUMBER() OVER () AS rn
    FROM third_places.stg_public_toilet
) stg
WHERE pt.toilet_id = stg.rn;

UPDATE third_places.public_toilet pt
SET locality_id = (
    SELECT l.locality_id
    FROM third_places.locality l
    WHERE ST_Within(pt.coords, l.boundary)
    LIMIT 1
);

SELECT
    COALESCE(l.locality_name, '*** UNMATCHED ***') AS suburb,
    COUNT(*) AS toilet_count
FROM third_places.public_toilet pt
LEFT JOIN third_places.locality l ON l.locality_id = pt.locality_id
GROUP BY l.locality_name
ORDER BY toilet_count DESC;

CREATE INDEX idx_toilet_coords   ON third_places.public_toilet USING GIST (coords);
CREATE INDEX idx_toilet_locality ON third_places.public_toilet (locality_id);


SELECT
    COUNT(*)                                    AS total,
    COUNT(*) FILTER (WHERE wheelchair = true)   AS wheelchair_accessible,
    COUNT(*) FILTER (WHERE baby_facil = true)   AS has_baby_facilities,
    COUNT(*) FILTER (WHERE female = true)       AS has_female,
    COUNT(*) FILTER (WHERE male = true)         AS has_male
FROM third_places.public_toilet;

SELECT
    pt.toilet_id,
    pt.female,
    pt.male,
    pt.wheelchair,
    pt.baby_facil,
    pt.address,
    l.locality_name AS suburb
FROM third_places.public_toilet pt
LEFT JOIN third_places.locality l ON l.locality_id = pt.locality_id
LIMIT 10;



-- locality stats

DROP MATERIALIZED VIEW IF EXISTS third_places.mv_locality_stats;
 
CREATE MATERIALIZED VIEW third_places.mv_locality_stats AS
SELECT
    l.locality_id,
    l.locality_name                                                        AS suburb_name,
    l.postcode,
 
    -- place counts
    COUNT(DISTINCT p.place_id)                                             AS total_places,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name IN ('cafe','bakery','fast_food','restaurant')) AS cafes_restaurants,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name IN ('bar','night_club'))                       AS bars_nightlife,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name = 'park')                                      AS parks_gardens,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name = 'playground')                                AS playgrounds,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name = 'museum')                                    AS museums,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name = 'library')                                   AS libraries,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name IN ('recreation','event_venue','landmark'))    AS recreation,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name = 'religious_place')                           AS religious_places,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name IN ('government','education','other'))         AS community,
    COUNT(DISTINCT p.place_id) FILTER (WHERE c.category_name IN ('entertainment','hotel','shopping'))       AS entertainment,
    ROUND(AVG(p.place_rating::numeric), 1)                                 AS avg_place_rating,
 
    -- street furniture counts
    COUNT(DISTINCT sf.gis_id) FILTER (WHERE sf.asset_type = 'Seat')             AS total_seats,
    COUNT(DISTINCT sf.gis_id) FILTER (WHERE sf.asset_type = 'Barbeque')         AS total_bbq,
    COUNT(DISTINCT sf.gis_id) FILTER (WHERE sf.asset_type = 'Drinking Fountain') AS total_fountains,
    COUNT(DISTINCT sf.gis_id) FILTER (WHERE sf.asset_type = 'Picnic Setting')   AS total_picnic,
 
    -- toilet counts
    COUNT(DISTINCT pt.toilet_id)                                           AS total_toilets,
    COUNT(DISTINCT pt.toilet_id) FILTER (WHERE pt.wheelchair = true)       AS wheelchair_toilets,
 
    NOW()                                                                  AS last_refreshed
 
FROM third_places.locality l
LEFT JOIN third_places.place           p   ON p.locality_id  = l.locality_id
LEFT JOIN third_places.category        c   ON c.category_id  = p.category_id
LEFT JOIN third_places.street_furniture sf ON sf.locality_id = l.locality_id
LEFT JOIN third_places.public_toilet   pt  ON pt.locality_id = l.locality_id
GROUP BY l.locality_id, l.locality_name, l.postcode
WITH DATA;

SELECT
    suburb_name,
    postcode,
    total_places,
    cafes_restaurants,
    bars_nightlife,
    parks_gardens,
    playgrounds,
    museums,
    libraries,
    total_seats,
    total_bbq,
    total_fountains,
    total_picnic,
    total_toilets,
    wheelchair_toilets,
    avg_place_rating,
    last_refreshed
FROM third_places.mv_locality_stats
ORDER BY total_places DESC;

