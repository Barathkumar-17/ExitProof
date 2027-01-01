CREATE TABLE key_replacements (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES cases(id),
  id uuid NOT NULL UNIQUE,
  record jsonb NOT NULL
);
CREATE INDEX key_replacements_history ON key_replacements(case_id, seq DESC);
CREATE UNIQUE INDEX one_active_replacement ON key_replacements(case_id)
  WHERE record->>'state' NOT IN ('complete','rolled_back','cancelled');
