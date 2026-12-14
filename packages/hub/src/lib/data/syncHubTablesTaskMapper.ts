import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { TaskStatus } from './TasksData';
import type { MappedRows, SyncTaskRow } from './syncHubTablesMappers.types';

const VALID_TASK_STATUS = new Set<TaskStatus>([
	'open',
	'active',
	'blocked',
	'waiting',
	'done',
	'paused',
	'cancelled'
]);

export function parseEpochMs(value: string | number | null | undefined): number | null {
	if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
	if (typeof value === 'string' && value.trim()) {
		const parsed = Date.parse(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return null;
}

function normalizeTaskStatus(raw?: string | null): TaskStatus {
	const lower = (raw ?? '').trim().toLowerCase();
	if (VALID_TASK_STATUS.has(lower as TaskStatus)) return lower as TaskStatus;
	if (lower === 'in_progress' || lower === 'running' || lower === 'working') return 'active';
	if (lower === 'needs-you' || lower === 'needs_you') return 'waiting';
	if (lower === 'completed' || lower === 'closed') return 'done';
	return 'open';
}

/** Requires BOTH overview.projects and agents to be present arrays; else leaves hub_tasks untouched. */
export function mapTaskRows(snapshot: Partial<OwnerHomeSnapshot>): MappedRows<SyncTaskRow> | null {
	const overview =
		snapshot.overview && 'projects' in snapshot.overview && Array.isArray(snapshot.overview.projects)
			? snapshot.overview
			: null;
	const hasAgents = Array.isArray(snapshot.agents);
	if (!overview || !hasAgents) return null;
	const byId = new Map<string, SyncTaskRow>();
	let skipped = 0;
	for (const proj of overview.projects ?? []) {
		for (const item of proj.items ?? []) {
			if (!item.id) continue;
			const updatedAt = parseEpochMs(item.updatedAt);
			if (updatedAt === null) {
				skipped++;
				continue;
			}
			byId.set(item.id, {
				id: item.id,
				title: item.title || item.id,
				status: normalizeTaskStatus(item.status),
				project: typeof (proj as { name?: unknown }).name === 'string' ? (proj as { name: string }).name : null,
				assignedAgent: null,
				assignedAt: null,
				latestNote: null,
				latestNoteAt: null,
				updatedAt
			});
		}
	}
	for (const agent of snapshot.agents ?? []) {
		const agentSince = parseEpochMs(agent.since);
		for (const task of agent.tasks ?? []) {
			if (!task.itemId) continue;
			const prev = byId.get(task.itemId);
			const updatedAt = prev?.updatedAt ?? agentSince;
			if (updatedAt === null) {
				skipped++;
				continue;
			}
			byId.set(task.itemId, {
				id: task.itemId,
				title: task.title || prev?.title || task.itemId,
				status: prev?.status ?? 'active',
				project: prev?.project ?? null,
				assignedAgent: agent.name || agent.id,
				assignedAt: agentSince,
				latestNote: agent.messages?.[0]?.text ?? prev?.latestNote ?? null,
				latestNoteAt: parseEpochMs(agent.messages?.[0]?.at) ?? prev?.latestNoteAt ?? null,
				updatedAt
			});
		}
	}
	return { rows: [...byId.values()], skipped };
}
