CREATE TABLE daynest_goals (
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 water_ml integer CHECK(water_ml BETWEEN 1 AND 20000),
 reading_minutes integer CHECK(reading_minutes BETWEEN 1 AND 1440)
);
