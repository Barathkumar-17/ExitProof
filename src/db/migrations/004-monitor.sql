CREATE TABLE monitor_settings (
  case_id uuid PRIMARY KEY REFERENCES cases(id),
  paused boolean NOT NULL DEFAULT false,
  minutes integer NOT NULL DEFAULT 1440 CHECK (minutes BETWEEN 15 AND 43200)
);
CREATE TABLE monitor_checks (
  resource_id uuid PRIMARY KEY REFERENCES resources(id),
  case_id uuid NOT NULL REFERENCES monitor_settings(case_id),
  due timestamptz NOT NULL,
  lease uuid, expires timestamptz,
  last_checked timestamptz,
  alert text CHECK (alert IN ('returned','unknown'))
);
CREATE INDEX monitor_queue ON monitor_checks(due);
CREATE TABLE monitor_usage (day date PRIMARY KEY, used integer NOT NULL CHECK (used >= 0));
CREATE TABLE monitor_cooldowns (provider text PRIMARY KEY, until_at timestamptz NOT NULL);

-- Legacy records lack a reliable provider-mode marker. Enroll only after fresh verification.
