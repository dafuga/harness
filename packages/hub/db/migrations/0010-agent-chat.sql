-- Chat indexes contain opaque identifiers, clocks and sealed account records.
CREATE TABLE agent_chats (
  account TEXT NOT NULL,
  scope TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  summary TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  read_sequence INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account, scope, chat_id)
);

CREATE INDEX agent_chats_by_recency ON agent_chats (account, scope, updated_at DESC, chat_id);

CREATE TABLE agent_chat_messages (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  account TEXT NOT NULL,
  scope TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  envelope TEXT NOT NULL,
  sender TEXT NOT NULL,
  target TEXT,
  delivery TEXT CHECK (delivery IN ('queued', 'delivered', 'refused', 'unconfirmed')),
  received_at INTEGER NOT NULL,
  UNIQUE (account, scope, message_id),
  FOREIGN KEY (account, scope, chat_id) REFERENCES agent_chats (account, scope, chat_id) ON DELETE CASCADE,
  CHECK ((target IS NULL) = (delivery IS NULL))
);

CREATE INDEX agent_chat_messages_by_thread ON agent_chat_messages (account, scope, chat_id, sequence);
CREATE INDEX agent_chat_messages_by_target ON agent_chat_messages (account, scope, target, sequence)
  WHERE delivery = 'queued';

-- Rollback: export the encrypted data before removing these tables.
-- DROP TABLE agent_chat_messages;
-- DROP TABLE agent_chats;
