-- Primary-key point reads, with one secondary index on a value that never changes.
-- Keep trace bytes separate from the small state read by each Inngest step.
CREATE TABLE cycles (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL,
  trace TEXT NOT NULL DEFAULT '',
  expires INTEGER NOT NULL,
  result INTEGER CHECK (result IN (0, 1))
) WITHOUT ROWID;
CREATE INDEX cycles_expiry ON cycles (expires);

CREATE TABLE scores (
  variant TEXT PRIMARY KEY CHECK (variant IN ('vacuum', 'spring')),
  completed INTEGER NOT NULL DEFAULT 0,
  successes INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
INSERT INTO scores (variant) VALUES ('vacuum'), ('spring');

-- Credit one outcome in the same transaction as the first successful finish.
-- No per-play history scan, even after the individual cycles expire.
CREATE TRIGGER credit_score AFTER UPDATE OF result ON cycles
WHEN NEW.result IS NOT NULL AND OLD.result IS NULL
BEGIN
  UPDATE scores SET completed = completed + 1, successes = successes + NEW.result
  WHERE variant = json_extract(NEW.data, '$.variant');
END;
PRAGMA optimize;
