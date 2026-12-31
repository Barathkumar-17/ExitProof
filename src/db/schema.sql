CREATE TABLE cases (
  id           uuid PRIMARY KEY,
  leaver       jsonb NOT NULL,
  successor    jsonb NOT NULL,
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN
    ('draft','discovering','awaiting_approval','running','paused',
     'verifying','complete','complete_with_gaps')),
  connections  jsonb NOT NULL DEFAULT '{}',
  blockers     jsonb NOT NULL DEFAULT '[]',
  created_by   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE identities (
  id               uuid PRIMARY KEY,
  case_id          uuid NOT NULL REFERENCES cases(id),
  person_role      text NOT NULL CHECK (person_role IN ('leaver','successor')),
  provider         text NOT NULL CHECK (provider IN ('github','clerk','asana')),
  provider_user_id text NOT NULL,
  label            text NOT NULL,
  confidence       text NOT NULL CHECK (confidence IN ('exact','uncertain')),
  match_method     text NOT NULL,
  confirmed_by     text,
  UNIQUE (case_id, person_role, provider, provider_user_id)
);
CREATE TABLE resources (
  id          uuid PRIMARY KEY,
  case_id     uuid NOT NULL REFERENCES cases(id),
  provider    text NOT NULL CHECK (provider IN ('github','clerk','asana')),
  kind        text NOT NULL,
  external_id text NOT NULL,
  metadata    jsonb NOT NULL,
  UNIQUE (case_id, provider, kind, external_id)
);
CREATE TABLE snapshots (
  id             uuid PRIMARY KEY,
  resource_id    uuid NOT NULL REFERENCES resources(id),
  original_owner text,
  captured_at    timestamptz NOT NULL DEFAULT now(),
  response_hash  text NOT NULL
);
CREATE TABLE plans (
  id            uuid PRIMARY KEY,
  case_id       uuid NOT NULL REFERENCES cases(id),
  version       integer NOT NULL,
  plan_hash     text NOT NULL,
  key_choices   jsonb NOT NULL DEFAULT '[]',
  warnings      jsonb NOT NULL DEFAULT '[]',
  approved_by   text,
  approved_at   timestamptz,
  superseded_at timestamptz,
  UNIQUE (case_id, version)
);
CREATE UNIQUE INDEX one_current_plan ON plans (case_id) WHERE superseded_at IS NULL;
CREATE TABLE steps (
  id             uuid PRIMARY KEY,
  plan_id        uuid NOT NULL REFERENCES plans(id),
  resource_id    uuid NOT NULL REFERENCES resources(id),
  action_id      text NOT NULL CHECK (action_id IN ('GH1','GH3','GH4','CL1','AS1','AS2')),
  position       integer NOT NULL,
  state          text NOT NULL DEFAULT 'pending' CHECK (state IN
    ('pending','running','retry_wait','needs_check','paused','done','failed')),
  target_state   jsonb NOT NULL,
  reason         text,
  attempts       integer NOT NULL DEFAULT 0,
  check_failures integer NOT NULL DEFAULT 0,
  next_run_at    timestamptz NOT NULL DEFAULT now(),
  lease_until    timestamptz,
  lease_version  integer NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, resource_id, action_id)
);
CREATE TABLE step_dependencies (
  step_id            uuid NOT NULL REFERENCES steps(id),
  depends_on_step_id uuid NOT NULL REFERENCES steps(id),
  PRIMARY KEY (step_id, depends_on_step_id),
  CHECK (step_id <> depends_on_step_id)
);
CREATE INDEX steps_ready_idx ON steps (next_run_at, id)
  WHERE state IN ('pending','running','retry_wait','needs_check');
CREATE TABLE attempts (
  id           uuid PRIMARY KEY,
  step_id      uuid NOT NULL REFERENCES steps(id),
  number       integer NOT NULL,
  request_hash text NOT NULL,
  outcome      text,
  http_status  integer,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);
CREATE TABLE verifications (
  id          uuid PRIMARY KEY,
  resource_id uuid NOT NULL REFERENCES resources(id),
  verdict     text NOT NULL CHECK (verdict IN ('closed','still_open','unknown')),
  reason      text NOT NULL,
  evidence    text NOT NULL,
  checked_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE events (
  id         uuid PRIMARY KEY,
  case_id    uuid NOT NULL REFERENCES cases(id),
  type       text NOT NULL,
  actor      text NOT NULL,
  details    jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE jobs (
  id            uuid PRIMARY KEY,
  case_id       uuid NOT NULL REFERENCES cases(id),
  kind          text NOT NULL CHECK (kind IN ('discover','verify')),
  state         text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','running','done','failed')),
  failures      integer NOT NULL DEFAULT 0,
  next_run_at   timestamptz NOT NULL DEFAULT now(),
  lease_until   timestamptz,
  lease_version integer NOT NULL DEFAULT 0
);
CREATE TABLE idempotency_keys (
  key          text NOT NULL,
  actor        text NOT NULL,
  request_hash text NOT NULL,
  response     jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor, key)
);
-- Simulated services only: lets a restarted worker see earlier changes.
CREATE TABLE simulator_worlds (
  case_id uuid PRIMARY KEY REFERENCES cases(id),
  world   jsonb NOT NULL
);
