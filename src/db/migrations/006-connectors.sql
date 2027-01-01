CREATE TABLE scan_connectors (
  id uuid PRIMARY KEY,
  simulated boolean NOT NULL,
  record jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_by text,
  approved_at timestamptz
);
