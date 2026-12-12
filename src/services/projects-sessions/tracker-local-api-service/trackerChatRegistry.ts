// @harness-uid u_g7kdpz7bel
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerChatSession, TrackerChatTurn } from '../TrackerLocalApiService.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';

const migration = `
CREATE TABLE IF NOT EXISTS chat_sessions(
 id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('cos','chat')),
 provider TEXT NOT NULL CHECK(provider IN ('agy','claude','codex')),
 model TEXT NOT NULL, effort TEXT NOT NULL, node TEXT NOT NULL, project TEXT,
 item_id TEXT NOT NULL UNIQUE, conversation_id TEXT, state TEXT NOT NULL CHECK(state IN ('active','stopped')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS chat_active_cos ON chat_sessions(node)
 WHERE role='cos' AND state='active';
CREATE TABLE IF NOT EXISTS chat_pending(
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES chat_sessions(id),
 text TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('stored','delivered'))
);
CREATE INDEX IF NOT EXISTS chat_by_session ON chat_pending(session_id);`;

/** Node-local queue entries commit in the same transaction as their corresponding journal notes. */
export class TrackerChatRegistry {
	constructor(private readonly store: TrackerPersistenceService) {
		const db = store.database;
		db.exec('SAVEPOINT tracker_chat_init');
		try {
			db.exec(migration);
			db.exec('RELEASE tracker_chat_init');
		} catch (error) {
			db.exec('ROLLBACK TO tracker_chat_init; RELEASE tracker_chat_init');
			throw error;
		}
	}
	list(): TrackerChatSession[] {
		return this.store.database
			.prepare('SELECT * FROM chat_sessions WHERE node=? ORDER BY created_at,id')
			.all(this.store.node) as TrackerChatSession[];
	}
	get(id: string): TrackerChatSession {
		const row = this.store.database
			.prepare('SELECT * FROM chat_sessions WHERE id=? AND node=?')
			.get(id, this.store.node) as TrackerChatSession | undefined;
		if (!row) throw trackerItemError('unknown local chat session', 404);
		return row;
	}
	chief(): TrackerChatSession | undefined {
		return this.store.database
			.prepare("SELECT * FROM chat_sessions WHERE node=? AND role='cos' AND state='active'")
			.get(this.store.node) as TrackerChatSession | undefined;
	}
	insert(row: TrackerChatSession): void {
		this.store.database
			.prepare(
				`INSERT INTO chat_sessions
  (id,role,provider,model,effort,node,project,item_id,conversation_id,state,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
			)
			.run(
				row.id,
				row.role,
				row.provider,
				row.model,
				row.effort,
				row.node,
				row.project,
				row.item_id,
				row.conversation_id,
				row.state,
				row.created_at,
				row.updated_at
			);
	}
	update(row: TrackerChatSession, conversation?: string): void {
		this.store.database
			.prepare(
				'UPDATE chat_sessions SET state=?,conversation_id=COALESCE(?,conversation_id),updated_at=? WHERE id=? AND node=?'
			)
			.run(row.state, conversation ?? null, this.store.now(), row.id, this.store.node);
	}
	enqueue(session: string, id: string, text: string): void {
		this.store.database
			.prepare("INSERT INTO chat_pending(id,session_id,text,phase) VALUES (?,?,?,'stored')")
			.run(id, session, text);
	}
	next(session: string): TrackerChatTurn | undefined {
		return this.store.database
			.prepare('SELECT * FROM chat_pending WHERE session_id=? ORDER BY rowid LIMIT 1')
			.get(session) as TrackerChatTurn | undefined;
	}
	advance(id: string, done: boolean): void {
		const sql = done
			? 'DELETE FROM chat_pending WHERE id=?'
			: "UPDATE chat_pending SET phase='delivered' WHERE id=? AND phase='stored'";
		if (!Number(this.store.database.prepare(sql).run(id).changes))
			throw trackerItemError('stale chat turn', 409);
	}
}
