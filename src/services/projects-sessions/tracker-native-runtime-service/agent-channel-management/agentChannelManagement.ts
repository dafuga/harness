// @harness-uid u_cjm5whpawm
import { randomUUID } from 'node:crypto';
import type { SqliteDatabase } from '../../../../core/development-tooling/sqliteTypes';
import { trackerItemError } from '../../../../utils/projects-sessions/trackerItemError';
import type { AgentChannelBinding } from '../../../agents-providers/AgentChannelService.types';
import type { AgentChannelChange, AgentChannelRoom } from './agentChannelManagement.types';

const schema = `CREATE TABLE IF NOT EXISTS agent_channel_assignments (
	room TEXT NOT NULL, configRevision INTEGER NOT NULL, revision TEXT NOT NULL, agent TEXT,
	PRIMARY KEY (room, configRevision)
)`;

export function agentChannelManagement(
	database: SqliteDatabase,
	rooms: readonly AgentChannelRoom[],
	mock: boolean
) {
	const { assignment, write } = assignments(database);
	function list(agentId: string) {
		return {
			mock,
			rooms: rooms
				.filter((room) => room.agentIds.includes(agentId))
				.map((room) => roomSummary(room, assignment(room), agentId))
		};
	}
	function change(agentId: string, input: AgentChannelChange, connect: boolean) {
		const room = rooms.find(({ binding }) => binding.id === input.roomId);
		if (!room?.agentIds.includes(agentId))
			throw trackerItemError('Channel not available to this agent', 404);
		const current = assignment(room);
		if (current.revision !== input.revision)
			throw trackerItemError('Channel assignment changed', 409);
		const required = connect ? null : agentId;
		if (current.agent !== required) throw trackerItemError('Channel assignment changed', 409);
		const update = write.run(
			room.binding.id,
			room.binding.revision,
			randomUUID(),
			connect ? agentId : null,
			current.revision
		);
		if (!update.changes) throw trackerItemError('Channel assignment changed', 409);
		return list(agentId);
	}
	function binding(query: Pick<AgentChannelBinding, 'platform' | 'installationId' | 'channelId'>) {
		const room = rooms.find(
			({ binding }) =>
				binding.platform === query.platform &&
				binding.installationId === query.installationId &&
				binding.channelId === query.channelId
		);
		if (!room) return undefined;
		const current = assignment(room);
		if (!current.agent || !room.agentIds.includes(current.agent)) return undefined;
		const base = room.binding;
		return {
			...base,
			agentId: current.agent,
			id: current.revision.startsWith('config-') ? base.id : `${base.id}:${current.revision}`
		};
	}
	return { binding, change, list };
}

function assignments(database: SqliteDatabase) {
	database.exec(schema);
	const read = database.prepare(
		'SELECT revision, agent FROM agent_channel_assignments WHERE room = ? AND configRevision = ?'
	);
	const write = database.prepare(`
		INSERT INTO agent_channel_assignments (room, configRevision, revision, agent)
		VALUES (?, ?, ?, ?)
		ON CONFLICT (room, configRevision) DO UPDATE SET revision = excluded.revision, agent = excluded.agent
		WHERE agent_channel_assignments.revision = ?
	`);
	function assignment(room: AgentChannelRoom): { agent: string | null; revision: string } {
		const result = read.get(room.binding.id, room.binding.revision);
		if (result) return result as { agent: string | null; revision: string };
		return {
			agent: room.initiallyConnected ? room.binding.agentId : null,
			revision: `config-${room.binding.revision}`
		};
	}
	return { assignment, write };
}

function roomSummary(
	room: AgentChannelRoom,
	current: { agent: string | null; revision: string },
	agentId: string
) {
	return {
		id: room.binding.id,
		revision: current.revision,
		platform: room.binding.platform,
		installation: room.installation,
		name: room.name,
		state: assignmentState(current.agent, agentId)
	};
}

function assignmentState(assigned: string | null, agent: string) {
	if (assigned === agent) return 'connected';
	return assigned ? 'occupied' : 'available';
}
