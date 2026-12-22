ALTER TABLE daynest_habits ADD COLUMN archived_at timestamptz;
ALTER TABLE daynest_daily ALTER COLUMN water_ml DROP NOT NULL, ALTER COLUMN water_ml DROP DEFAULT, ALTER COLUMN reading_minutes DROP NOT NULL, ALTER COLUMN reading_minutes DROP DEFAULT;
