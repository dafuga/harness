import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import { runIgnoreExpiryJob } from './ignoreExpiryJob';
import { runRecurringJob } from './recurringJob';
import { runRemindersJob } from './remindersJob';
import type { TimerJobFence } from './timerFence.types';
import type { ItemSqlRow, RecurringJobDeps, TimerDispatcherOptions } from './timerInternals.types';
import { initializeTimerTables } from './timerSchema';
import type {
	TimerAlarmPort,
	TimerDispatchSummary,
	TimerItem,
	TimerJobName,
	TimerJobOutcome,
	TimerStorePort
} from './timers.types';
import { runWebPushJob } from './webPushJob';

export const timerJobNames: readonly TimerJobName[] = [
	'web-push',
	'reminders',
	'ignore-expiry',
	'recurring'
];

/** Single durable timer dispatcher for web-push, reminders, ignore-expiry, and recurring jobs. */
export class TrackerHubTimerDispatcher {
	readonly #sql: SqlStorage;
	readonly #store: TimerStorePort;
	readonly #fence: TimerJobFence;
	readonly #alarm: TimerAlarmPort;
	readonly #sinks: TimerDispatcherOptions['sinks'];
	readonly #now: () => number;
	readonly #timeZone?: string;
	#running = false;

	constructor(options: TimerDispatcherOptions) {
		initializeTimerTables(options.storage);
		this.#sql = options.storage.sql;
		this.#store = options.store;
		this.#fence = options.fence;
		this.#alarm = options.alarm;
		this.#sinks = options.sinks;
		this.#now = options.now ?? Date.now;
		this.#timeZone = options.timeZone;
	}

	/** Execute one fenced pass across all four timer jobs and schedule the next DO alarm. */
	async dispatch(): Promise<TimerDispatchSummary> {
		if (this.#running) {
			return emptySummary(this.#now());
		}
		this.#running = true;
		try {
			return await this.runAll();
		} finally {
			this.#running = false;
		}
	}

	private async runAll(): Promise<TimerDispatchSummary> {
		const now = this.#now();
		const jobs = await this.runJobs(now);
		const nextAlarmAt = earliestAlarm(Object.values(jobs));
		if (nextAlarmAt !== null) {
			await this.#alarm.setAlarm(nextAlarmAt);
		} else {
			await this.#alarm.deleteAlarm();
		}
		return { at: now, nextAlarmAt, jobs };
	}

	private async runJobs(now: number): Promise<Record<TimerJobName, TimerJobOutcome>> {
		const deps = { sql: this.#sql, store: this.#store, fence: this.#fence, now };
		const ignoreExpiry = runIgnoreExpiryJob({ ...deps, timeZone: this.#timeZone });
		const { recurring, reminders } = await runScheduleJobs(deps, this.#sinks, ignoreExpiry.effects);
		const webPush = await runWebPushJob({ ...deps, sink: this.#sinks.webPush });
		return {
			'web-push': webPush,
			reminders,
			'ignore-expiry': ignoreExpiry,
			recurring
		};
	}
}

/** Shared schedule execution for the authorized alarm and the account-bound server factory. */
export async function runScheduleJobs(
	deps: Omit<RecurringJobDeps, 'sink'>,
	sinks: Pick<TimerDispatcherOptions['sinks'], 'process' | 'reminders'>,
	firstCounter: number
) {
	const recurring = await runRecurringJob({ ...deps, sink: sinks.process }, firstCounter);
	const reminders = await runRemindersJob({ ...deps, sink: sinks.reminders });
	return { recurring, reminders };
}

/** Adapt a Durable Object SQLite storage and TrackerHubStore into TimerStorePort. */
export function createSqlTimerStorePort(
	storage: DurableObjectStorage,
	hubStore: TrackerHubStore
): TimerStorePort {
	return {
		node: hubStore.node,
		dbId: hubStore.dbId,
		maxSeq: () => hubStore.maxSeq(),
		listItems: () => readAllItems(storage.sql),
		getItem: (id) => readSingleItem(storage.sql, id),
		applyOps: (ops) => hubStore.applyOps(ops)
	};
}

function readAllItems(sql: SqlStorage): TimerItem[] {
	return sql
		.exec<ItemSqlRow>('SELECT id, state, clocks FROM items ORDER BY id')
		.toArray()
		.map(parseItemRow);
}

function readSingleItem(sql: SqlStorage, id: string): TimerItem | undefined {
	const row = sql
		.exec<ItemSqlRow>('SELECT id, state, clocks FROM items WHERE id = ?', id)
		.toArray()[0];
	return row ? parseItemRow(row) : undefined;
}

function parseItemRow(row: ItemSqlRow): TimerItem {
	return {
		id: row.id,
		state: JSON.parse(row.state) as Record<string, unknown>,
		clocks: JSON.parse(row.clocks) as Record<string, string>
	};
}

function earliestAlarm(outcomes: readonly TimerJobOutcome[]): number | null {
	let earliest: number | null = null;
	for (const outcome of outcomes) {
		if (outcome.nextAt === null) continue;
		earliest = earliest === null ? outcome.nextAt : Math.min(earliest, outcome.nextAt);
	}
	return earliest;
}

function emptySummary(at: number): TimerDispatchSummary {
	const skipped = (job: TimerJobName): TimerJobOutcome => ({
		job,
		ran: false,
		effects: 0,
		nextAt: null
	});
	return {
		at,
		nextAlarmAt: null,
		jobs: {
			'web-push': skipped('web-push'),
			reminders: skipped('reminders'),
			'ignore-expiry': skipped('ignore-expiry'),
			recurring: skipped('recurring')
		}
	};
}
