ALTER TABLE events ADD COLUMN seq integer, ADD COLUMN previous text, ADD COLUMN event_hash text;
CREATE TABLE event_heads (
  case_id uuid PRIMARY KEY REFERENCES cases(id),
  seq integer NOT NULL,
  hash text NOT NULL
);

CREATE FUNCTION evidence_time(t timestamptz) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT to_char(t AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;

CREATE FUNCTION evidence_digest(a text,d jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(a,d)::text,'UTF8')),'hex')
$$;

CREATE FUNCTION chain_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  encoded text;
BEGIN
  INSERT INTO event_heads VALUES (NEW.case_id,0,repeat('0',64)) ON CONFLICT DO NOTHING;
  SELECT seq+1,hash INTO NEW.seq,NEW.previous FROM event_heads WHERE case_id=NEW.case_id FOR UPDATE;
  encoded := '[' || concat_ws(',',to_json(NEW.case_id),NEW.seq,to_json(NEW.id),
    to_json(evidence_time(NEW.created_at)),to_json(NEW.type),
    to_json(evidence_digest(NEW.actor,NEW.details)),to_json(NEW.previous)) || ']';
  NEW.event_hash := encode(sha256(convert_to(encoded,'UTF8')),'hex');
  UPDATE event_heads SET seq=NEW.seq, hash=NEW.event_hash WHERE case_id=NEW.case_id;
  RETURN NEW;
END $$;

CREATE TRIGGER append_event BEFORE INSERT ON events FOR EACH ROW EXECUTE FUNCTION chain_event();
CREATE TRIGGER import_event BEFORE UPDATE OF seq ON events FOR EACH ROW EXECUTE FUNCTION chain_event();
DO $$
DECLARE
  old_id uuid;
BEGIN
  FOR old_id IN SELECT id FROM events ORDER BY case_id,created_at,id LOOP
    UPDATE events SET seq=0 WHERE id=old_id;
  END LOOP;
END $$;
DROP TRIGGER import_event ON events;
ALTER TABLE events ALTER COLUMN seq SET NOT NULL, ALTER COLUMN previous SET NOT NULL,
  ALTER COLUMN event_hash SET NOT NULL, ADD UNIQUE(case_id,seq);
