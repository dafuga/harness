-- Rollback for a separately approved migration: DROP TABLE hub_collaboration_records
-- Retain these private records during application rollback.
CREATE TABLE hub_collaboration_records (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision TEXT NOT NULL CHECK (length(revision) = 40),
  records TEXT NOT NULL CHECK (json_valid(records))
);
INSERT INTO hub_collaboration_records (id, revision, records) VALUES (
  1,
  '0000000000000000000000000000000000000000',
  '{"schemaVersion":1,"projects":[],"members":[],"invitations":[],"threads":[]}'
);
