// @harness-uid u_g7kdpz7bel
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerChatSession, TrackerChatTurn } from '../TrackerLocalApiService.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import {
	parseHubMessageNote,
	hubMessageLine
} from '../../../utils/projects-sessions/hubSessionMessages';
import { chatSettings } from './trackerChatSessions';

const migration = `
CREATE TABLE IF NOT EXISTS chat_inbox(
 id TEXT PRIMARY KEY, session TEXT NOT NULL, item TEXT NOT NULL, text TEXT NOT NULL, claimed INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS chat_unclaimed ON chat_inbox(claimed) WHERE claimed=0;
CREATE TABLE IF NOT EXISTS chat_checkpoint(node TEXT PRIMARY KEY, seq INTEGER NOT NULL);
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
	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly fleet = false
	) {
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
			.prepare('SELECT * FROM chat_sessions WHERE node=? OR ? ORDER BY created_at,id')
			.all(this.store.node, Number(this.fleet)) as TrackerChatSession[];
	}
	get(id: string): TrackerChatSession {
		const row = this.store.database
			.prepare('SELECT * FROM chat_sessions WHERE id=? AND (node=? OR ?)')
			.get(id, this.store.node, Number(this.fleet)) as TrackerChatSession | undefined;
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
		const change = () =>
			this.store.database
				.prepare(
					'UPDATE chat_sessions SET state=?,conversation_id=COALESCE(?,conversation_id),updated_at=? WHERE id=? AND node=?'
				)
				.run(row.state, conversation ?? null, this.store.now(), row.id, this.store.node);
		if (this.fleet && row.role === 'chat' && this.get(row.id).state !== row.state)
			this.store.appendLocal(
				{ itemId: row.item_id, fields: { chatState: row.state }, actor: 'chat' },
				change
			);
		else change();
	}
	enqueue(session: string, id: string, text: string): void {
		if (this.fleet)
			this.store.database
				.prepare("INSERT OR IGNORE INTO chat_inbox VALUES (?,?,'','',1)")
				.run(id, session);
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

	project(nodes: readonly string[]): TrackerChatSession[] {
		const { database: db, node } = this.store;
		const cursor = db.prepare('SELECT seq FROM chat_checkpoint WHERE node=?').get(node) as
			| { seq: number }
			| undefined;
		const end = this.store.maxSeq();
		if (end === (cursor?.seq ?? 0)) return [];
		db.exec('SAVEPOINT chat_sync');
		try {
			let seq = cursor?.seq ?? 0;
			while (seq < end) {
				const page = this.store.opsSince(seq, 256);
				if (!page.length) break;
				for (const op of page)
					if (op.node !== node && nodes.includes(op.node)) receive(this.store, this, op);
				seq = page[page.length - 1].seq;
			}
			const rows = claim(this.store, this);
			db.prepare('INSERT OR REPLACE INTO chat_checkpoint VALUES (?,?)').run(node, end);
			db.exec('RELEASE chat_sync');
			return rows;
		} catch (error) {
			db.exec('ROLLBACK TO chat_sync; RELEASE chat_sync');
			throw error;
		}
	}
}
function receive(
	store: TrackerPersistenceService,
	registry: TrackerChatRegistry,
	op: { item_id: string; node: string; fields: Readonly<Record<string, unknown>> }
) {
	const { item_id: item, node: source, fields } = op;
	const db = store.database;
	const row = readSession(item, fields.chatSession as Record<string, unknown> | undefined);
	if (row && !db.prepare('SELECT 1 FROM chat_sessions WHERE id=? OR item_id=?').get(row.id, item))
		registry.insert(row);
	if (fields.chatState === 'stopped' || fields.chatState === 'active')
		db.prepare("UPDATE chat_sessions SET state=? WHERE node=? AND item_id=? AND role='chat'").run(
			fields.chatState,
			source,
			item
		);
	if (fields.chatHost === store.node && typeof fields['note+'] === 'string')
		storeTurn(store, item, fields['note+']);
}
function readSession(item: string, value?: Record<string, unknown>) {
	if (
		value?.role !== 'chat' ||
		value.item_id !== item ||
		typeof value.id !== 'string' ||
		!/^[0-9a-f-]{36}$/.test(value.id) ||
		typeof value.node !== 'string' ||
		typeof value.created_at !== 'number'
	)
		return undefined;
	try {
		const config = chatSettings(value, value.node);
		return {
			...config,
			id: value.id,
			item_id: item,
			conversation_id: null,
			state: 'active' as const,
			created_at: value.created_at,
			updated_at: value.created_at
		};
	} catch {
		return undefined;
	}
}
function storeTurn(store: TrackerPersistenceService, item: string, note: string) {
	const db = store.database;
	const event = parseHubMessageNote(note);
	if (event?.type !== 'message' || event.target.kind !== 'chat' || !event.id.startsWith(item + '-'))
		return;
	if (!event.text || event.text.length > 2000 || event.text !== hubMessageLine(event.text)) return;
	db.prepare('INSERT OR IGNORE INTO chat_inbox(id,session,item,text) VALUES (?,?,?,?)').run(
		event.id,
		event.target.sessionId,
		item,
		event.text
	);
}
function claim(store: TrackerPersistenceService, registry: TrackerChatRegistry) {
	const db = store.database;
	const ready = db
		.prepare(
			`SELECT i.id,i.session,i.text FROM chat_inbox i JOIN chat_sessions s
			ON s.id=i.session AND s.item_id=i.item WHERE s.node=? AND s.role='chat' AND i.claimed=0 ORDER BY i.rowid`
		)
		.all(store.node) as { id: string; session: string; text: string }[];
	const sessions = new Set<string>();
	for (const turn of ready) {
		registry.enqueue(turn.session, turn.id, turn.text);
		db.prepare("UPDATE chat_inbox SET claimed=1,text='' WHERE id=?").run(turn.id);
		sessions.add(turn.session);
	}
	return [...sessions].map((id) => registry.get(id));
}
