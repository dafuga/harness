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

function toEpochMs(value: string | number | null | undefined, fallback: number): number {
	if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
	if (typeof value === 'string' && value.trim()) {
		const parsed = Date.parse(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return fallback;
}

function normalizeTaskStatus(raw?: string | null): TaskStatus {
	const lower = (raw ?? '').trim().toLowerCase();
	if (VALID_TASK_STATUS.has(lower as TaskStatus)) return lower as TaskStatus;
	if (lower === 'in_progress' || lower === 'running' || lower === 'working') return 'active';
	if (lower === 'needs-you' || lower === 'needs_you') return 'waiting';
	if (lower === 'completed' || lower === 'closed') return 'done';
	return 'open';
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

export function mapTaskRows(snapshot: Partial<OwnerHomeSnapshot>, fallbackMs: number): SyncTaskRow[] | null {
	const hasOverview = Boolean(snapshot.overview && Array.isArray(snapshot.overview.projects));
	const hasAgents = Array.isArray(snapshot.agents);
	if (!hasOverview && !hasAgents) return null;
	const byId = new Map<string, SyncTaskRow>();
	for (const proj of snapshot.overview?.projects ?? []) {
		for (const item of proj.items ?? []) {
			if (!item.id) continue;
			byId.set(item.id, {
				id: item.id,
				title: item.title || item.id,
				status: normalizeTaskStatus(item.status),
				project: proj.name ?? null,
				assignedAgent: null,
				assignedAt: null,
				latestNote: null,
				latestNoteAt: null,
				updatedAt: toEpochMs(item.updatedAt, fallbackMs)
			});
		}
	}
	for (const agent of snapshot.agents ?? []) {
		for (const task of agent.tasks ?? []) {
			if (!task.itemId) continue;
			const prev = byId.get(task.itemId);
			byId.set(task.itemId, {
				id: task.itemId,
				title: task.title || prev?.title || task.itemId,
				status: prev?.status ?? 'active',
				project: prev?.project ?? null,
				assignedAgent: agent.name || agent.id,
				assignedAt: toEpochMs(agent.since, fallbackMs),
				latestNote: agent.messages?.[0]?.text ?? prev?.latestNote ?? null,
				latestNoteAt: agent.messages?.[0]?.at ? toEpochMs(agent.messages[0].at, fallbackMs) : (prev?.latestNoteAt ?? null),
				updatedAt: prev?.updatedAt ?? toEpochMs(agent.since, fallbackMs)
			});
		}
	}
	return [...byId.values()];
}

export function mapNeedsYouRows(asks: HomeOpenAsk[] | undefined, fallbackMs: number) {
	if (!Array.isArray(asks)) return null;
	return asks.map((ask) => {
		const ts = toEpochMs(ask.since, fallbackMs);
		return {
			id: `${ask.agentId}:${ask.itemId}`,
			itemId: ask.itemId,
			agentId: ask.agentId,
			title: ask.title,
			question: ask.question,
			optionsJson: JSON.stringify(ask.options ?? []),
			confirmKind: ask.confirm ?? null,
			createdAt: ts,
			updatedAt: ts
		};
	});
}

export function mapAgentRows(agents: HomeAgent[] | undefined, fallbackMs: number) {
	if (!Array.isArray(agents)) return null;
	return agents.map((a) => ({
		id: a.id,
		name: a.name,
		state: a.state,
		machine: a.machine ?? null,
		model: a.model ?? null,
		currentTask: a.task || null,
		sessionCount: a.sessions ?? 0,
		taskCount: a.tasks?.length ?? 0,
		latestMessage: a.messages?.[0]?.text ?? a.question ?? null,
		updatedAt: toEpochMs(a.since, fallbackMs)
	}));
}

export function mapReminderRows(reminders: HomeReminder[] | undefined, fallbackMs: number) {
	if (!Array.isArray(reminders)) return null;
	return reminders.map((r) => {
		const dueAt = toEpochMs(r.at, fallbackMs);
		const updatedAt = toEpochMs(r.updatedAt, fallbackMs);
		return {
			id: r.itemId,
			itemId: r.itemId,
			title: r.title,
			scope: r.group ?? 'personal',
			armedAt: updatedAt,
			dueAt,
			receiptState: r.due ?? null,
			updatedAt
		};
	});
}

export function mapPlanRows(plans: HomePlan[] | undefined, fallbackMs: number) {
	if (!Array.isArray(plans)) return null;
	return plans.map((p) => ({
		id: p.id,
		title: p.title,
		project: p.project ?? null,
		state: p.state,
		stage: p.stage ?? null,
		stepsDone: p.done ?? 0,
		stepsTotal: p.total ?? 0,
		stepsJson: JSON.stringify(p.steps ?? []),
		updatedAt: toEpochMs(p.updatedAt, fallbackMs)
	}));
}

export function mapScheduledRows(snapshot: Partial<OwnerHomeSnapshot>, fallbackMs: number) {
	const sources = [snapshot.scheduled, snapshot.overdue, snapshot.providers?.routines].filter(
		(list): list is HomeRun[] => Array.isArray(list)
	);
	if (!sources.length) return null;
	const byId = new Map<string, HomeRun>();
	for (const list of sources) for (const run of list) if (run.id) byId.set(run.id, run);
	return [...byId.values()].map((r) => ({
		id: r.id,
		title: r.title,
		source: r.source,
		dueState: r.whenDue?.state ?? (r.paused ? 'paused' : 'scheduled'),
		dueAt: toEpochMs(r.at, fallbackMs),
		agent: r.agent ?? null,
		machine: r.machine ?? null,
		recurrence: r.recurring ? 'recurring' : null,
		updatedAt: fallbackMs
	}));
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
