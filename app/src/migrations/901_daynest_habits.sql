CREATE TABLE daynest_habits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,id)
);
CREATE TABLE daynest_habit_days (
 user_id uuid NOT NULL,
 habit_id uuid NOT NULL,
 day date NOT NULL,
 PRIMARY KEY(user_id,habit_id,day),
 FOREIGN KEY(user_id,habit_id) REFERENCES daynest_habits(user_id,id) ON DELETE CASCADE
);
