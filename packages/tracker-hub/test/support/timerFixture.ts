import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TrackerHubSqlStore } from '../../src/lib/projects-sessions/store/TrackerHubSqlStore';
import {
	createMockTimerSinks,
	createSqlTimerStorePort,
	formatHubHlc,
	timerJobNames,
	TrackerHubTimerDispatcher,
	TrackerJobFenceStore
} from '../../src/lib/projects-sessions/timers';
import type {
	MockTimerSinks,
	TimerAlarmPort,
	TimerJobName
} from '../../src/lib/projects-sessions/timers';
import type { FixtureMutable, TimerTestFixture } from './timerFixture.types';

export type { TimerTestFixture };

/** Create an offline SQLite-backed durable timer fixture with fake time and fake sinks. */
export function createTimerFixture(
	initialNow = Date.parse('2026-12-17T10:00:00Z'),
	databasePath = ':memory:'
): TimerTestFixture {
	const db = new DatabaseSync(databasePath);
	const storage = createSqliteStorage(db);
	const alarm = createAlarmRecorder();
	const sinks = createMockTimerSinks({ TRACKER_TIMER_MOCK: '1', NODE_ENV: 'test' });
	const state = createMutableState(storage, alarm.port, sinks, initialNow);

	return {
		storage,
		sinks,
		get hubStore() {
			return state.hubStore;
		},
		get fence() {
			return state.fence;
		},
		get dispatcher() {
			return state.dispatcher;
		},
		now: () => state.currentNow,
		setNow: (ms) => {
			state.currentNow = ms;
		},
		advance: (ms) => {
			state.currentNow += ms;
		},
		alarmAt: () => alarm.current(),
		pushOp(itemId, fields, node = 'fixture-spoke') {
			const hlc = formatHubHlc(state.currentNow, state.opCounter++, node);
			state.hubStore.applyOps([{ op_id: hlc, item_id: itemId, fields, hlc, node }]);
		},
		readItemState: (itemId) => readItemState(storage.sql, itemId),
		enableWorkerJobs: (jobs = timerJobNames) => enableJobs(state.fence, jobs),
		restartDispatcher: () => rebuildState(state, storage, alarm.port, sinks),
		close: () => db.close()
	};
}

function createMutableState(
	storage: DurableObjectStorage,
	alarm: TimerAlarmPort,
	sinks: MockTimerSinks,
	initialNow: number
): FixtureMutable {
	const state = { currentNow: initialNow, opCounter: 0 } as FixtureMutable;
	rebuildState(state, storage, alarm, sinks);
	return state;
}

function rebuildState(
	state: FixtureMutable,
	storage: DurableObjectStorage,
	alarm: TimerAlarmPort,
	sinks: MockTimerSinks
): void {
	const now = () => state.currentNow;
	state.hubStore = new TrackerHubSqlStore(storage, {
		node: 'cloudflare-hub',
		dbId: 'synthetic-timer-db',
		now
	});
	state.fence = new TrackerJobFenceStore(storage, {
		dbId: () => state.hubStore.dbId,
		maxSeq: () => state.hubStore.maxSeq(),
		now
	});
	state.dispatcher = new TrackerHubTimerDispatcher({
		storage,
		store: createSqlTimerStorePort(storage, state.hubStore),
		fence: state.fence,
		alarm,
		sinks: { webPush: sinks.webPush, reminders: sinks.reminders, process: sinks.process },
		now
	});
}

function createAlarmRecorder() {
	let current: number | null = null;
	const port: TimerAlarmPort = {
		setAlarm(atMs) {
			current = atMs;
		},
		deleteAlarm() {
			current = null;
		}
	};
	return { port, current: () => current };
}

function enableJobs(fence: TrackerJobFenceStore, jobs: readonly TimerJobName[]): void {
	for (const job of jobs) {
		const state = fence.readState(job);
		const reply = fence.setJobOwner({ job, owner: 'worker', generation: state.generation });
		if (!reply.ok) throw new Error(`failed to enable ${job}: ${reply.error}`);
	}
}

function readItemState(sql: SqlStorage, itemId: string): Record<string, unknown> | undefined {
	const row = sql
		.exec<{ state: string }>('SELECT state FROM items WHERE id = ?', itemId)
		.toArray()[0];
	return row ? (JSON.parse(row.state) as Record<string, unknown>) : undefined;
}

function createSqliteStorage(db: DatabaseSync): DurableObjectStorage {
	let depth = 0;
	const sql = {
		exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) {
			if (bindings.length === 0 && query.trim().includes(';')) {
				db.exec(query);
				return cursor<T>([]);
			}
			const stmt = db.prepare(query);
			const params = bindings as Array<string | number | null | Uint8Array>;
			const isReader = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(query);
			const rows = isReader ? (stmt.all(...params) as T[]) : (stmt.run(...params), []);
			return cursor<T>(rows);
		}
	};
	return {
		sql,
		transactionSync<T>(fn: () => T): T {
			const point = `sp_${++depth}`;
			db.exec(`SAVEPOINT ${point}`);
			try {
				const result = fn();
				db.exec(`RELEASE SAVEPOINT ${point}`);
				return result;
			} catch (error) {
				db.exec(`ROLLBACK TO SAVEPOINT ${point}`);
				db.exec(`RELEASE SAVEPOINT ${point}`);
				throw error;
			}
		}
	} as unknown as DurableObjectStorage;
}

function cursor<T>(rows: T[]) {
	return {
		toArray: () => rows,
		one: () => {
			if (rows.length !== 1) throw new Error(`expected 1 row, got ${rows.length}`);
			return rows[0];
		}
	};
}

/** Keep the same SQLite file while replacing all dispatcher and sink state. */
export function temporaryTimerDatabase() {
	const dir = mkdtempSync(join(tmpdir(), 'hub-retry-'));
	return {
		path: join(dir, 'timer.sqlite'),
		remove: () => rmSync(dir, { recursive: true, force: true })
	};
}
