CREATE TABLE daynest_daily (
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 day date NOT NULL,
 water_ml integer NOT NULL DEFAULT 0 CHECK (water_ml BETWEEN 0 AND 20000),
 reading_minutes integer NOT NULL DEFAULT 0 CHECK (reading_minutes BETWEEN 0 AND 1440),
 PRIMARY KEY (user_id, day)
);
