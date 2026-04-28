-- Iteration 2 Epic 3: Mood tags for "Know Before You Go"
--
-- This migration is additive and safe to rerun. It uses the existing
-- third_places.mood_tag and third_places.place_mood tables deployed in RDS,
-- then adds the fields and submission history needed for daily Melbourne-time
-- mood aggregation.

BEGIN;

CREATE SCHEMA IF NOT EXISTS third_places;

INSERT INTO third_places.mood_tag (mood_name, mood_emoji)
VALUES
    ('quiet', NULL),
    ('lively', NULL),
    ('cozy', NULL),
    ('studious', NULL),
    ('social', NULL),
    ('relaxing', NULL)
ON CONFLICT (mood_name) DO UPDATE
SET mood_emoji = COALESCE(third_places.mood_tag.mood_emoji, EXCLUDED.mood_emoji);

ALTER TABLE third_places.place_mood
    ADD COLUMN IF NOT EXISTS mood_date DATE,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW();

UPDATE third_places.place_mood
SET mood_date = (NOW() AT TIME ZONE 'Australia/Melbourne')::DATE
WHERE mood_date IS NULL;

ALTER TABLE third_places.place_mood
    ALTER COLUMN mood_date SET DEFAULT ((NOW() AT TIME ZONE 'Australia/Melbourne')::DATE),
    ALTER COLUMN mood_date SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'place_mood_place_id_mood_id_key'
          AND conrelid = 'third_places.place_mood'::regclass
    ) THEN
        ALTER TABLE third_places.place_mood
            ADD CONSTRAINT place_mood_place_id_mood_id_key UNIQUE (place_id, mood_id);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS third_places.place_mood_vote (
    vote_id SERIAL PRIMARY KEY,
    place_id VARCHAR NOT NULL REFERENCES third_places.place(place_id) ON DELETE CASCADE,
    mood_id INT NOT NULL REFERENCES third_places.mood_tag(mood_id) ON DELETE RESTRICT,
    confirmed_present BOOLEAN NOT NULL DEFAULT TRUE,
    user_lat NUMERIC(10, 7) NOT NULL,
    user_lng NUMERIC(10, 7) NOT NULL,
    distance_m NUMERIC(10, 2) NOT NULL,
    melbourne_date DATE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    source TEXT NOT NULL DEFAULT 'api'
);

CREATE INDEX IF NOT EXISTS idx_place_mood_place_date
    ON third_places.place_mood (place_id, mood_date);

CREATE INDEX IF NOT EXISTS idx_place_mood_mood_date
    ON third_places.place_mood (mood_id, mood_date);

CREATE INDEX IF NOT EXISTS idx_place_mood_vote_place_date
    ON third_places.place_mood_vote (place_id, melbourne_date);

CREATE INDEX IF NOT EXISTS idx_place_mood_vote_mood_date
    ON third_places.place_mood_vote (mood_id, melbourne_date);

CREATE INDEX IF NOT EXISTS idx_place_mood_vote_created_at
    ON third_places.place_mood_vote (created_at);

COMMIT;
