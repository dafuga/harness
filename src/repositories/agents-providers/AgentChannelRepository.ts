// @harness-uid u_faxbz2thne
import { randomUUID } from 'node:crypto';
import type { SqliteDatabase } from '../../core/development-tooling/sqliteTypes';
import type { AgentChannelTurn } from '../../services/agents-providers/AgentChannelService.types';
import type { ChannelDeliveryState, ClaimedAgentChannelTurn } from './AgentChannelRepository.types';

const schema = `
	CREATE TABLE IF NOT EXISTS agent_channel_turns (
		id TEXT PRIMARY KEY NOT NULL, conversation TEXT NOT NULL, payload TEXT,
		answer TEXT, available INTEGER NOT NULL, lease TEXT, leaseUntil INTEGER NOT NULL DEFAULT 0,
		delivery TEXT, outcome TEXT
	);
	CREATE INDEX IF NOT EXISTS agent_channel_ready ON agent_channel_turns (available, leaseUntil)
		WHERE payload IS NOT NULL;
	CREATE INDEX IF NOT EXISTS agent_channel_conversation ON agent_channel_turns (conversation)
		WHERE payload IS NOT NULL;
`;

const claimNext = `
	UPDATE agent_channel_turns SET lease = ?, leaseUntil = ?
	WHERE rowid = (
		SELECT next.rowid FROM agent_channel_turns AS next
		WHERE next.payload IS NOT NULL AND next.available <= ? AND next.leaseUntil <= ?
		AND NOT EXISTS (
			SELECT 1 FROM agent_channel_turns AS prior
			WHERE prior.conversation = next.conversation AND prior.rowid < next.rowid
			AND prior.payload IS NOT NULL
		)
		ORDER BY next.available, next.rowid LIMIT 1
	)
	RETURNING payload, answer
`;

export class AgentChannelRepository {
	constructor(private readonly database: SqliteDatabase) {
		this.database.exec(schema);
	}

	enqueue(turn: AgentChannelTurn, at: number): void {
		this.database
			.prepare(
				'INSERT INTO agent_channel_turns (id, conversation, payload, available) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING'
			)
			.run(turn.id, turn.conversationId, JSON.stringify(turn), at);
	}

	claim(now: number, leaseMs: number): ClaimedAgentChannelTurn | undefined {
		const lease = randomUUID();
		const row = this.database.prepare(claimNext).get(lease, now + leaseMs, now, now) as
			| { payload: string; answer: string | null }
			| undefined;
		return row
			? { turn: JSON.parse(row.payload) as AgentChannelTurn, lease, answer: row.answer }
			: undefined;
	}

	saveAnswer(claimed: ClaimedAgentChannelTurn, answer: string): boolean {
		return Boolean(
			this.database
				.prepare('UPDATE agent_channel_turns SET answer = ? WHERE id = ? AND lease = ?')
				.run(answer, claimed.turn.id, claimed.lease).changes
		);
	}

	wait(claimed: ClaimedAgentChannelTurn, available: number): void {
		this.database
			.prepare(
				'UPDATE agent_channel_turns SET available = ?, lease = NULL, leaseUntil = 0 WHERE id = ? AND lease = ?'
			)
			.run(available, claimed.turn.id, claimed.lease);
	}

	finish(claimed: ClaimedAgentChannelTurn, outcome: string): void {
		this.database
			.prepare(
				`UPDATE agent_channel_turns SET outcome = ?, payload = NULL, answer = NULL, lease = NULL, leaseUntil = 0,
			delivery = CASE WHEN delivery = 'reserved' THEN 'unconfirmed' ELSE delivery END
			WHERE id = ? AND lease = ?`
			)
			.run(outcome, claimed.turn.id, claimed.lease);
	}

	reserveAuto(claimed: ClaimedAgentChannelTurn): boolean {
		return Boolean(
			this.database
				.prepare(
					"UPDATE agent_channel_turns SET delivery = 'reserved' WHERE id = ? AND lease = ? AND delivery IS NULL"
				)
				.run(claimed.turn.id, claimed.lease).changes
		);
	}

	finishAuto(
		claimed: ClaimedAgentChannelTurn,
		delivery: Exclude<ChannelDeliveryState, 'reserved'>
	): void {
		this.database
			.prepare(
				"UPDATE agent_channel_turns SET delivery = ? WHERE id = ? AND lease = ? AND delivery = 'reserved'"
			)
			.run(delivery, claimed.turn.id, claimed.lease);
	}

	delivery(id: string): ChannelDeliveryState | undefined {
		const row = this.database
			.prepare('SELECT delivery FROM agent_channel_turns WHERE id = ?')
			.get(id) as { delivery: ChannelDeliveryState | null } | undefined;
		return row?.delivery ?? undefined;
	}
}
