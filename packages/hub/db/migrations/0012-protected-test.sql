-- Short-lived Simulator accounts. Provisioning is restricted to the operator, never HTTP.
CREATE TABLE IF NOT EXISTS protected_test_sessions (
 run TEXT PRIMARY KEY,
 verifier TEXT NOT NULL,
 deadline INTEGER NOT NULL,
 record TEXT
);
