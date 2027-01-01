CREATE TABLE scan_rosters (
  scope text PRIMARY KEY,
  people jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE access_scans (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  scope text NOT NULL REFERENCES scan_rosters(scope),
  summary jsonb NOT NULL,
  report jsonb NOT NULL,
  people jsonb NOT NULL
);
CREATE INDEX access_scans_scope ON access_scans(scope, seq DESC);
