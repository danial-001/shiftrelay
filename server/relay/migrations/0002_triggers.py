"""The rules that make a signed handover permanent, enforced by Postgres itself (ADR 002, ADR 006).

Error messages start with a prefix (sealed:, append_only:, not_sealed:, readback_missing:) that the API
maps to a plain sentence, so even a code path we forgot returns a clear message.
The only bypass is `SET LOCAL shiftrelay.purge = 'on'`, used inside the "delete line" transaction.
"""

from django.db import migrations

FORWARD = r"""
-- 1) A handover row can't be updated or deleted once it is acknowledged.
CREATE FUNCTION relay_handover_sealed() RETURNS trigger AS $$
BEGIN
  IF current_setting('shiftrelay.purge', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF OLD.status = 'acknowledged' THEN
    RAISE EXCEPTION 'sealed: handover % was acknowledged at %', OLD.id, OLD.acknowledged_at
      USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;

CREATE TRIGGER handover_sealed BEFORE UPDATE OR DELETE ON relay_handover
  FOR EACH ROW EXECUTE FUNCTION relay_handover_sealed();

-- 2) Rows that belong to a sealed handover can't be added, changed or removed.
CREATE FUNCTION relay_child_sealed() RETURNS trigger AS $$
DECLARE
  hid bigint;
  st text;
  ack timestamptz;
BEGIN
  IF current_setting('shiftrelay.purge', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  -- Check the old parent (UPDATE/DELETE) and the new parent (INSERT/UPDATE).
  FOREACH hid IN ARRAY ARRAY[
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN
      CASE WHEN TG_TABLE_NAME IN ('relay_handoverentry', 'relay_opened') THEN (to_jsonb(OLD)->>'handover_id')::bigint
           ELSE (SELECT e.handover_id FROM relay_handoverentry e WHERE e.id = (to_jsonb(OLD)->>'entry_id')::bigint) END
    END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN
      CASE WHEN TG_TABLE_NAME IN ('relay_handoverentry', 'relay_opened') THEN (to_jsonb(NEW)->>'handover_id')::bigint
           ELSE (SELECT e.handover_id FROM relay_handoverentry e WHERE e.id = (to_jsonb(NEW)->>'entry_id')::bigint) END
    END
  ] LOOP
    CONTINUE WHEN hid IS NULL;
    SELECT h.status, h.acknowledged_at INTO st, ack FROM relay_handover h WHERE h.id = hid;
    IF st = 'acknowledged' THEN
      RAISE EXCEPTION 'sealed: handover % was acknowledged at %', hid, ack USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;

CREATE TRIGGER entry_sealed BEFORE INSERT OR UPDATE OR DELETE ON relay_handoverentry
  FOR EACH ROW EXECUTE FUNCTION relay_child_sealed();
CREATE TRIGGER entryaction_sealed BEFORE INSERT OR UPDATE OR DELETE ON relay_entryaction
  FOR EACH ROW EXECUTE FUNCTION relay_child_sealed();
CREATE TRIGGER entrycontingency_sealed BEFORE INSERT OR UPDATE OR DELETE ON relay_entrycontingency
  FOR EACH ROW EXECUTE FUNCTION relay_child_sealed();
CREATE TRIGGER readback_sealed BEFORE INSERT OR UPDATE OR DELETE ON relay_readback
  FOR EACH ROW EXECUTE FUNCTION relay_child_sealed();
CREATE TRIGGER opened_sealed BEFORE INSERT OR UPDATE OR DELETE ON relay_opened
  FOR EACH ROW EXECUTE FUNCTION relay_child_sealed();

-- 3) Logs and corrections are append-only.
CREATE FUNCTION relay_append_only() RETURNS trigger AS $$
BEGIN
  IF current_setting('shiftrelay.purge', true) = 'on' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'append_only: % rows can''t be changed', TG_TABLE_NAME USING ERRCODE = 'P0001';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER issuelog_append_only BEFORE UPDATE OR DELETE ON relay_issuelog
  FOR EACH ROW EXECUTE FUNCTION relay_append_only();
CREATE TRIGGER actionupdate_append_only BEFORE UPDATE OR DELETE ON relay_actionupdate
  FOR EACH ROW EXECUTE FUNCTION relay_append_only();
CREATE TRIGGER correction_append_only BEFORE UPDATE OR DELETE ON relay_correction
  FOR EACH ROW EXECUTE FUNCTION relay_append_only();

-- 4) Corrections only on entries of acknowledged handovers.
CREATE FUNCTION relay_correction_needs_seal() RETURNS trigger AS $$
DECLARE st text;
BEGIN
  SELECT h.status INTO st FROM relay_handoverentry e JOIN relay_handover h ON h.id = e.handover_id
   WHERE e.id = NEW.entry_id;
  IF st IS DISTINCT FROM 'acknowledged' THEN
    RAISE EXCEPTION 'not_sealed: add corrections only after the handover is acknowledged' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER correction_needs_seal BEFORE INSERT ON relay_correction
  FOR EACH ROW EXECUTE FUNCTION relay_correction_needs_seal();

-- 5) ADR 006: every Stop and Warn station needs a read-back (20+ characters) before the handover is acknowledged.
--    Deferred to commit, so it checks the final state of the transaction.
CREATE FUNCTION relay_readback_required() RETURNS trigger AS $$
DECLARE missing text;
BEGIN
  IF NEW.status = 'acknowledged' AND OLD.status IS DISTINCT FROM 'acknowledged' THEN
    SELECT e.station_code INTO missing
      FROM relay_handoverentry e LEFT JOIN relay_readback r ON r.entry_id = e.id
     WHERE e.handover_id = NEW.id AND e.severity IN ('stop', 'warn')
       AND (r.id IS NULL OR length(btrim(r.text)) < 20)
     ORDER BY e.position LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'readback_missing: station % needs a read-back', missing USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER handover_readback_required AFTER UPDATE ON relay_handover
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION relay_readback_required();
"""

BACKWARD = r"""
DROP TRIGGER IF EXISTS handover_readback_required ON relay_handover;
DROP FUNCTION IF EXISTS relay_readback_required();
DROP TRIGGER IF EXISTS correction_needs_seal ON relay_correction;
DROP FUNCTION IF EXISTS relay_correction_needs_seal();
DROP TRIGGER IF EXISTS issuelog_append_only ON relay_issuelog;
DROP TRIGGER IF EXISTS actionupdate_append_only ON relay_actionupdate;
DROP TRIGGER IF EXISTS correction_append_only ON relay_correction;
DROP FUNCTION IF EXISTS relay_append_only();
DROP TRIGGER IF EXISTS entry_sealed ON relay_handoverentry;
DROP TRIGGER IF EXISTS entryaction_sealed ON relay_entryaction;
DROP TRIGGER IF EXISTS entrycontingency_sealed ON relay_entrycontingency;
DROP TRIGGER IF EXISTS readback_sealed ON relay_readback;
DROP TRIGGER IF EXISTS opened_sealed ON relay_opened;
DROP FUNCTION IF EXISTS relay_child_sealed();
DROP TRIGGER IF EXISTS handover_sealed ON relay_handover;
DROP FUNCTION IF EXISTS relay_handover_sealed();
"""


class Migration(migrations.Migration):
    dependencies = [("relay", "0001_initial")]
    operations = [migrations.RunSQL(FORWARD, BACKWARD)]
