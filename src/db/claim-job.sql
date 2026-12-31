WITH next_job AS (
  SELECT id FROM jobs
  WHERE state IN ('pending','running') AND next_run_at <= now()
    AND (lease_until IS NULL OR lease_until <= now())
  ORDER BY next_run_at, id
  FOR UPDATE SKIP LOCKED LIMIT 1
)
UPDATE jobs j SET state = 'running',
  failures = failures + (j.lease_until IS NOT NULL)::int,
  lease_until = clock_timestamp() + $1::int * interval '1 second',
  lease_version = lease_version + 1
FROM next_job n WHERE j.id = n.id
RETURNING j.*;
