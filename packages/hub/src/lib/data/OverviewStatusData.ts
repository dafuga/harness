export interface OverviewStatusSummary {
	activeTasksCount: number;
	blockedTasksCount: number;
	needsYouCount: number;
	activeAgentsCount: number;
	upcomingRemindersCount: number;
	syncedAt: number;
}

export interface ReadOverviewStatusResult {
	overview: OverviewStatusSummary;
}

export class OverviewNotSyncedError extends Error {
	readonly code = 'NOT_SYNCED';
	constructor() {
		super('No Hub tables have been synced for this owner yet.');
	}
}

export class OverviewReadError extends Error {
	readonly code = 'D1_READ_FAILED';
	constructor(message: string) {
		super(message);
	}
}

async function countTable(
	db: D1Database,
	sql: string,
	ownerId: string
): Promise<{ count: number; maxSynced: number | null }> {
	const row = await db
		.prepare(sql)
		.bind(ownerId)
		.first<{ count: number; max_synced: number | null }>();
	return {
		count: typeof row?.count === 'number' ? row.count : 0,
		maxSynced: typeof row?.max_synced === 'number' ? row.max_synced : null
	};
}

export async function readOwnerOverviewStatus(
	db: D1Database,
	ownerId: string
): Promise<ReadOverviewStatusResult> {
	let tasks: { count: number; maxSynced: number | null };
	let blockedTasks: { count: number; maxSynced: number | null };
	let asks: { count: number; maxSynced: number | null };
	let agents: { count: number; maxSynced: number | null };
	let reminders: { count: number; maxSynced: number | null };
	try {
		[tasks, blockedTasks, asks, agents, reminders] = await Promise.all([
			countTable(
				db,
				"SELECT COUNT(*) AS count, MAX(synced_at) AS max_synced FROM hub_tasks WHERE owner_id = ? AND status NOT IN ('done', 'cancelled')",
				ownerId
			),
			countTable(
				db,
				"SELECT COUNT(*) AS count, MAX(synced_at) AS max_synced FROM hub_tasks WHERE owner_id = ? AND status = 'blocked'",
				ownerId
			),
			countTable(
				db,
				'SELECT COUNT(*) AS count, MAX(synced_at) AS max_synced FROM hub_needs_you WHERE owner_id = ?',
				ownerId
			),
			countTable(
				db,
				"SELECT COUNT(*) AS count, MAX(synced_at) AS max_synced FROM hub_agents WHERE owner_id = ? AND state != 'offline'",
				ownerId
			),
			countTable(
				db,
				'SELECT COUNT(*) AS count, MAX(synced_at) AS max_synced FROM hub_reminders WHERE owner_id = ?',
				ownerId
			)
		]);
	} catch (cause) {
		throw new OverviewReadError(cause instanceof Error ? cause.message : String(cause));
	}
	const stamps = [
		tasks.maxSynced,
		blockedTasks.maxSynced,
		asks.maxSynced,
		agents.maxSynced,
		reminders.maxSynced
	].filter((v): v is number => v !== null);
	if (!stamps.length) throw new OverviewNotSyncedError();
	return {
		overview: {
			activeTasksCount: tasks.count,
			blockedTasksCount: blockedTasks.count,
			needsYouCount: asks.count,
			activeAgentsCount: agents.count,
			upcomingRemindersCount: reminders.count,
			syncedAt: Math.max(...stamps)
		}
	};
}
