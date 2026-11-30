CREATE TABLE IF NOT EXISTS team_members (
  id serial PRIMARY KEY,
  name varchar(100) NOT NULL CHECK (length(btrim(name)) > 0),
  department varchar(100) NOT NULL CHECK (length(btrim(department)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (department, name)
);
