// @harness-uid u_chatrepoaa
import type { SqliteDatabase, SqliteValue } from '../../core/development-tooling/sqliteTypes';
import type {
	CreateTrackerChatSessionInput,
	TrackerChatSession,
	TrackerChatSessionFilter,
	TrackerChatSessionPatch,
	TrackerChatSessionRole
} from './TrackerChatSessionRepository.types';

export type * from './TrackerChatSessionRepository.types';

const columns =
	'id, role, provider, model, effort, node, project, item_id, conversation_id, state, created_at, updated_at';

/** Reads and writes Tracker `chat_sessions` records in SQLite. */
export class TrackerChatSessionRepository {
	constructor(private readonly database: SqliteDatabase) {}

	list(filter: TrackerChatSessionFilter = {}): TrackerChatSession[] {
		const clauses: string[] = [];
		const values: SqliteValue[] = [];
		for (const key of ['role', 'state', 'node', 'project'] as const) {
			const value = filter[key];
			if (!value) continue;
			clauses.push(`${key} = ?`);
			values.push(value);
		}
		const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
		return this.database
			.prepare(`SELECT ${columns} FROM chat_sessions ${where} ORDER BY created_at DESC, id DESC`)
			.all(...values) as unknown as TrackerChatSession[];
	}

	get(id: string): TrackerChatSession | undefined {
		return this.database.prepare(`SELECT ${columns} FROM chat_sessions WHERE id = ?`).get(id) as
			| TrackerChatSession
			| undefined;
	}

	findActiveByRole(role: TrackerChatSessionRole, node?: string): TrackerChatSession | undefined {
		const sql = node
			? `SELECT ${columns} FROM chat_sessions WHERE role = ? AND node = ? AND state != 'stopped' ORDER BY updated_at DESC, id DESC LIMIT 1`
			: `SELECT ${columns} FROM chat_sessions WHERE role = ? AND state != 'stopped' ORDER BY updated_at DESC, id DESC LIMIT 1`;
		return (
			node ? this.database.prepare(sql).get(role, node) : this.database.prepare(sql).get(role)
		) as TrackerChatSession | undefined;
	}

	create(input: CreateTrackerChatSessionInput): TrackerChatSession {
		const state = input.state ?? 'idle';
		this.database
			.prepare(
				`INSERT INTO chat_sessions(${columns})
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.run(
				input.id,
				input.role,
				input.provider,
				input.model,
				input.effort,
				input.node,
				input.project ?? null,
				input.item_id,
				input.conversation_id ?? null,
				state,
				input.now,
				input.now
			);
		return this.get(input.id)!;
	}

	update(id: string, patch: TrackerChatSessionPatch): TrackerChatSession | undefined {
		const current = this.get(id);
		if (!current) return undefined;
		const state = patch.state ?? current.state;
		const conversationId =
			patch.conversation_id === undefined ? current.conversation_id : patch.conversation_id;
		this.database
			.prepare(
				'UPDATE chat_sessions SET state = ?, conversation_id = ?, updated_at = ? WHERE id = ?'
			)
			.run(state, conversationId, patch.updated_at, id);
		return this.get(id);
	}

	stop(id: string, updatedAt: string): TrackerChatSession | undefined {
		return this.update(id, { state: 'stopped', updated_at: updatedAt });
	}
}
