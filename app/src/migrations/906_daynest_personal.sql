CREATE TABLE daynest_journal(user_id uuid REFERENCES users(id) ON DELETE CASCADE,day date NOT NULL,body text NOT NULL DEFAULT '',PRIMARY KEY(user_id,day));
CREATE TABLE daynest_vision(user_id uuid REFERENCES users(id) ON DELETE CASCADE,id uuid DEFAULT gen_random_uuid(),title text NOT NULL,detail text NOT NULL DEFAULT '',done boolean NOT NULL DEFAULT false,PRIMARY KEY(user_id,id));
ALTER TABLE daynest_habits ADD COLUMN weekdays integer[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6];
