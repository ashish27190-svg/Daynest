ALTER TABLE daynest_daily ADD COLUMN sleep_minutes integer CHECK (sleep_minutes BETWEEN 0 AND 1440), ADD COLUMN mood integer CHECK (mood BETWEEN 1 AND 5);
