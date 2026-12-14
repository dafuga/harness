import type {
	HomeAgent,
	HomeOpenAsk,
	HomePlan,
	HomeReminder,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { MappedRows, SyncTaskRow } from './syncHubTablesMappers.types';
import { mapTaskRows, parseEpochMs } from './syncHubTablesTaskMapper';

export type { MappedRows, SyncTaskRow };
export { mapTaskRows, parseEpochMs };

function dedupeById<T extends { id: string }>(rows: T[]): T[] {
	const byId = new Map<string, T>();
	for (const row of rows) byId.set(row.id, row);
	return [...byId.values()];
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
			// The snapshot's `due` is a second date, not a delivery receipt; none is published.
			receiptState: null,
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

/**
 * Requires scheduled and overdue. Without a routines reading only Tracker runs are known, so
 * `trackerOnly` tells the writer to keep the Claude runs it already stored.
 */
export function mapScheduledRows(snapshot: Partial<OwnerHomeSnapshot>, fallbackUpdatedAt: number) {
	if (!Array.isArray(snapshot.scheduled) || !Array.isArray(snapshot.overdue)) return null;
	const routines = snapshot.providers?.routines;
	const trackerOnly = !Array.isArray(routines);
	const listed = [...snapshot.scheduled, ...snapshot.overdue];
	const combined = trackerOnly
		? listed.filter((run) => run.source === 'tracker')
		: [...listed, ...routines];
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
	return { rows: dedupeById(rows), skipped, trackerOnly };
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
