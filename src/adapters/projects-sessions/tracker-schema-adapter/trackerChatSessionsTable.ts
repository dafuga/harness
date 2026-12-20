// @harness-uid u_chattblaaa
/**
 * Persistent registry of standalone model chats and chat-adapter-backed Chief of Staff sessions.
 */
export const trackerChatSessionsTable = `
CREATE TABLE IF NOT EXISTS chat_sessions(
	id TEXT PRIMARY KEY,
	role TEXT NOT NULL,
	provider TEXT NOT NULL,
	model TEXT NOT NULL,
	effort TEXT NOT NULL,
	node TEXT NOT NULL,
	project TEXT,
	item_id TEXT NOT NULL,
	conversation_id TEXT,
	state TEXT NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_sessions_node_state ON chat_sessions(node, state);
CREATE INDEX IF NOT EXISTS chat_sessions_item ON chat_sessions(item_id);
`;
