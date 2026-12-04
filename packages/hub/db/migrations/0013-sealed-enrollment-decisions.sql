-- 0013-sealed-enrollment-decisions
CREATE TABLE sealed_enrollment_decisions (
  account TEXT NOT NULL,
  request_id TEXT NOT NULL,
  approver TEXT NOT NULL,
  entry_hash TEXT,
  publication TEXT,
  created_at INTEGER NOT NULL,
  CHECK ((entry_hash IS NULL) = (publication IS NULL)),
  PRIMARY KEY (account, request_id)
);

-- Rollback:
-- DROP TABLE sealed_enrollment_decisions;
