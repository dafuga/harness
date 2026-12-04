-- Apply only to the independent identity authority's database.
CREATE TABLE enrollment_codes (
	request_id TEXT PRIMARY KEY NOT NULL,
	account_id TEXT NOT NULL,
	request_digest TEXT NOT NULL,
	code_mac TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	wrong_attempts INTEGER NOT NULL DEFAULT 0 CHECK (wrong_attempts BETWEEN 0 AND 5),
	confirmed_by TEXT,
	confirmed_until INTEGER,
	CHECK ((confirmed_by IS NULL) = (confirmed_until IS NULL))
);
