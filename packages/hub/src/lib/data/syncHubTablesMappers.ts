import type {
	HomeAgent,
	HomeOpenAsk,
	HomePlan,
	HomeReminder,
	HomeRun,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { TaskStatus } from './TasksData';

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

function dedupeById<T extends { id: string }>(rows: T[]): T[] {
	const byId = new Map<string, T>();
	for (const row of rows) byId.set(row.id, row);
	return [...byId.values()];
}

export interface MappedRows<T> {
	rows: T[];
	skipped: number;
}

export interface SyncTaskRow {
	id: string;
	title: string;
	status: TaskStatus;
	project: string | null;
	assignedAgent: string | null;
	assignedAt: number | null;
	latestNote: string | null;
	latestNoteAt: number | null;
	updatedAt: number;
}

/** Requires BOTH overview.projects and agents to be present arrays; else leaves hub_tasks untouched. */
export function mapTaskRows(snapshot: Partial<OwnerHomeSnapshot>): MappedRows<SyncTaskRow> | null {
	const hasOverview = Boolean(snapshot.overview && Array.isArray(snapshot.overview.projects));
	const hasAgents = Array.isArray(snapshot.agents);
	if (!hasOverview || !hasAgents) return null;
	const byId = new Map<string, SyncTaskRow>();
	let skipped = 0;
	for (const proj of snapshot.overview!.projects ?? []) {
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
				project: proj.name ?? null,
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

export function mapNeedsYouRows(asks: HomeOpenAsk[] | undefined) {
	if (!Array.isArray(asks)) return null;
	const rows = [];
	let skipped = 0;
	for (const ask of asks) {
		const ts = parseEpochMs(ask.since);
		if (ts === null) {
			skipped++;
			continue;
		}
		rows.push({
			id: `${ask.agentId}:${ask.itemId}`,
			itemId: ask.itemId,
			agentId: ask.agentId,
			title: ask.title,
			question: ask.question,
			optionsJson: JSON.stringify(ask.options ?? []),
			confirmKind: ask.confirm ?? null,
			createdAt: ts,
			updatedAt: ts
		});
	}
	return { rows: dedupeById(rows), skipped };
}

export function mapAgentRows(agents: HomeAgent[] | undefined) {
	if (!Array.isArray(agents)) return null;
	const rows = [];
	let skipped = 0;
	for (const a of agents) {
		const updatedAt = parseEpochMs(a.since);
		if (updatedAt === null) {
			skipped++;
			continue;
		}
		rows.push({
			id: a.id,
			name: a.name,
			state: a.state,
			machine: a.machine ?? null,
			model: a.model ?? null,
			currentTask: a.task || null,
			sessionCount: a.sessions ?? 0,
			taskCount: a.tasks?.length ?? 0,
			latestMessage: a.messages?.[0]?.text ?? a.question ?? null,
			updatedAt
		});
	}
	return { rows: dedupeById(rows), skipped };
}

export function mapReminderRows(reminders: HomeReminder[] | undefined) {
	if (!Array.isArray(reminders)) return null;
	const rows = [];
	let skipped = 0;
	for (const r of reminders) {
		const dueAt = parseEpochMs(r.at);
		const updatedAt = parseEpochMs(r.updatedAt);
		if (dueAt === null || updatedAt === null) {
			skipped++;
			continue;
		}
		rows.push({
			id: r.itemId,
			itemId: r.itemId,
			title: r.title,
			scope: r.group ?? 'personal',
			armedAt: updatedAt,
			dueAt,
			receiptState: r.due ?? null,
			updatedAt
		});
	}
	return { rows: dedupeById(rows), skipped };
}

export function mapPlanRows(plans: HomePlan[] | undefined) {
	if (!Array.isArray(plans)) return null;
	const rows = [];
	let skipped = 0;
	for (const p of plans) {
		const updatedAt = parseEpochMs(p.updatedAt);
		if (updatedAt === null) {
			skipped++;
			continue;
		}
		rows.push({
			id: p.id,
			title: p.title,
			project: p.project ?? null,
			state: p.state,
			stage: p.stage ?? null,
			stepsDone: p.done ?? 0,
			stepsTotal: p.total ?? 0,
			stepsJson: JSON.stringify(p.steps ?? []),
			updatedAt
		});
	}
	return { rows: dedupeById(rows), skipped };
}

/** Requires all three scheduled sources (scheduled, overdue, providers.routines) to be present arrays. */
export function mapScheduledRows(snapshot: Partial<OwnerHomeSnapshot>, fallbackUpdatedAt: number) {
	if (
		!Array.isArray(snapshot.scheduled) ||
		!Array.isArray(snapshot.overdue) ||
		!Array.isArray(snapshot.providers?.routines)
	)
		return null;
	const combined = [...snapshot.scheduled, ...snapshot.overdue, ...snapshot.providers.routines];
	const rows = [];
	let skipped = 0;
	for (const r of combined) {
		if (!r.id) continue;
		const dueAt = parseEpochMs(r.at);
		if (dueAt === null) {
			skipped++;
			continue;
		}
		rows.push({
			id: r.id,
			title: r.title,
			source: r.source,
			dueState: r.whenDue?.state ?? (r.paused ? 'paused' : 'scheduled'),
			dueAt,
			agent: r.agent ?? null,
			machine: r.machine ?? null,
			recurrence: r.recurring ? 'recurring' : null,
			updatedAt: fallbackUpdatedAt
		});
	}
	return { rows: dedupeById(rows), skipped };
}

export function mapQuotaRow(snapshot: Partial<OwnerHomeSnapshot>) {
	const hasQuota = Array.isArray(snapshot.providers?.quota);
	const hasUsage = Array.isArray(snapshot.quotaUsage);
	if (!hasQuota && !hasUsage) return null;
	return {
		quotaJson: hasQuota ? JSON.stringify(snapshot.providers!.quota) : null,
		quotaUsageJson: hasUsage ? JSON.stringify(snapshot.quotaUsage) : null
	};
}
