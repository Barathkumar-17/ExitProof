WITH next_step AS (
  SELECT s.id FROM steps s JOIN plans p ON p.id = s.plan_id
  WHERE p.approved_at IS NOT NULL AND p.superseded_at IS NULL
    AND s.next_run_at <= now()
    AND (s.lease_until IS NULL OR s.lease_until < now())
    AND (s.state IN ('running','retry_wait','needs_check')
      OR (s.state = 'pending' AND NOT EXISTS (
        SELECT 1 FROM step_dependencies d
        JOIN steps previous ON previous.id = d.depends_on_step_id
        WHERE d.step_id = s.id AND previous.state NOT IN ('done','failed'))))
  ORDER BY s.next_run_at, s.position, s.id
  FOR UPDATE OF s SKIP LOCKED LIMIT 1
)
UPDATE steps s
SET state = CASE WHEN s.state IN ('running','needs_check') THEN 'needs_check' ELSE 'running' END,
    check_failures = s.check_failures + (s.lease_until IS NOT NULL)::int,
    lease_until = now() + $1::int * interval '1 second',
    lease_version = s.lease_version + 1
FROM next_step n WHERE s.id = n.id
RETURNING s.*;
