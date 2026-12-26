// @harness-uid u_e7x5dhawh4
import { SqliteAdapter } from '../../adapters/development-tooling/SqliteAdapter';
import type { SqliteDatabase, SqliteStatement } from '../../core/development-tooling/sqliteTypes';
import type {
	TrackerNotificationQueue,
	TrackerNotificationState
} from '../../services/projects-sessions/TrackerNotificationService.types';
import type { TrackerNotificationQueueOptions } from './TrackerNotificationQueueRepository.types';
import {
	initializeQueueSchema,
	validateQueueTable
} from './tracker-notification-queue-repository/legacyQueueSchema';
import {
	attentionItemsTable,
	attentionTable,
	callbackTable,
	flagTable,
	outboxTable,
	reminderTable
} from './tracker-notification-queue-repository/legacyQueueTables';
import { notificationExclusivity } from './tracker-notification-queue-repository/queueExclusivity';
import {
	readQueueMetadata,
	writeQueueMetadata
} from './tracker-notification-queue-repository/queueMetadata';
import {
	readOpenOutbox,
	settledOutbox
} from './tracker-notification-queue-repository/settledOutbox';
import {
	readQueueTable,
	validateTable,
	writeQueueTable
} from './tracker-notification-queue-repository/queueTable';

const trackedQueueTables = [
	'deliveries',
	'reminders',
	'webhook_outbox',
	'webhook_flags',
	'cos_queue',
	'cos_state',
	'harness_notification_inflight'
] as const;

const trackedMetaKeys =
	"('webhook_seq','webhook_paused','cos_init','cos_force','cos_last_attempt_at','cos_last_sent_at','cos_last_error','cos_digests_sent')";

function installQueueDirtyTracker(database: SqliteDatabase): void {
	database.exec(
		'CREATE TEMP TABLE IF NOT EXISTS _harness_nq_dirty(id INTEGER PRIMARY KEY CHECK(id = 1), rev INTEGER NOT NULL);' +
			'INSERT OR IGNORE INTO _harness_nq_dirty(id, rev) VALUES (1, 0);'
	);
	for (const table of trackedQueueTables) {
		for (const event of ['INSERT', 'UPDATE', 'DELETE'] as const) {
			const name = `_harness_nq_${table}_${event.toLowerCase()}`;
			database.exec(
				`CREATE TEMP TRIGGER IF NOT EXISTS ${name} AFTER ${event} ON main.${table} ` +
					`BEGIN UPDATE _harness_nq_dirty SET rev = rev + 1 WHERE id = 1; END;`
			);
		}
	}
	for (const [event, ref] of [
		['INSERT', 'NEW'],
		['UPDATE', 'NEW'],
		['DELETE', 'OLD']
	] as const) {
		database.exec(
			`CREATE TEMP TRIGGER IF NOT EXISTS _harness_nq_meta_${event.toLowerCase()} AFTER ${event} ON main.meta ` +
				`WHEN ${ref}.k IN ${trackedMetaKeys} BEGIN UPDATE _harness_nq_dirty SET rev = rev + 1 WHERE id = 1; END;`
		);
	}
}

/** Shares the legacy Tracker queue tables and adds a durable slot for an unacknowledged send. */
export class TrackerNotificationQueueRepository implements TrackerNotificationQueue {
	readonly exclusive: TrackerNotificationQueue['exclusive'];
	private readonly storage: SqliteAdapter;
	private readonly callbacks: ReturnType<typeof callbackTable>;
	private cached?: { stamp: string; state: TrackerNotificationState };
	private dataVersionStatement?: SqliteStatement;
	private dirtyRevStatement?: SqliteStatement;

	constructor(
		private readonly database: SqliteDatabase,
		private readonly options: TrackerNotificationQueueOptions
	) {
		this.storage = new SqliteAdapter(database, []);
		this.callbacks = callbackTable(options.resolveDestination);
		this.exclusive = notificationExclusivity(database);
		this.storage.transaction(() => {
			initializeQueueSchema(database);
			validateTable(database, this.callbacks);
			validateTable(database, reminderTable);
			validateTable(database, outboxTable);
			validateTable(database, flagTable);
			validateTable(database, attentionTable);
			validateTable(database, attentionItemsTable);
			validateQueueTable(database, 'meta', 'k', ['v']);
			validateQueueTable(database, 'harness_notification_inflight', 'slot', ['attempt']);
		});
		installQueueDirtyTracker(database);
	}

	peek<T>(inspect: (state: Readonly<TrackerNotificationState>) => T): T {
		const state = this.currentState();
		return inspect({ ...state, settledOutbox: settledOutbox(this.database) });
	}

	update<T>(change: (state: TrackerNotificationState) => T): T {
		return this.storage.transaction(() => {
			const before = this.currentState();
			const draft = cloneNotificationState(before);
			draft.settledOutbox = settledOutbox(this.database);
			try {
				const result = change(draft);
				this.write(before, draft);
				delete draft.settledOutbox;
				this.cached = draft.inFlight ? undefined : { stamp: this.stamp(), state: draft };
				return result;
			} catch (error) {
				this.cached = undefined;
				throw error;
			}
		});
	}

	private currentState(): TrackerNotificationState {
		const stamp = this.stamp();
		if (this.cached?.stamp === stamp) return this.cached.state;
		const state = this.read();
		this.cached = { stamp, state };
		return state;
	}

	private stamp(): string {
		const version = (this.dataVersionStatement ??=
			this.database.prepare('PRAGMA data_version')).get() as { data_version?: number } | undefined;
		const dirty = (this.dirtyRevStatement ??= this.database.prepare(
			'SELECT rev FROM temp._harness_nq_dirty WHERE id = 1'
		)).get() as { rev?: number } | undefined;
		return `${version?.data_version ?? 0}:${dirty?.rev ?? 0}`;
	}

	private read(): TrackerNotificationState {
		const db = this.database;
		const metadata = readQueueMetadata(db);
		return {
			callbacks: readQueueTable(db, this.callbacks),
			reminders: readQueueTable(db, reminderTable),
			flags: readQueueTable(db, flagTable),
			outbox: readOpenOutbox(db, metadata.inFlight),
			attention: readQueueTable(db, attentionTable),
			attentionItems: readQueueTable(db, attentionItemsTable),
			...metadata
		};
	}

	private write(before: TrackerNotificationState, after: TrackerNotificationState): void {
		const db = this.database;
		writeQueueTable(db, this.callbacks, before.callbacks, after.callbacks);
		writeQueueTable(db, reminderTable, before.reminders, after.reminders);
		writeQueueTable(db, flagTable, before.flags, after.flags);
		writeQueueTable(db, outboxTable, before.outbox, after.outbox);
		writeQueueTable(db, attentionTable, before.attention, after.attention);
		writeQueueTable(db, attentionItemsTable, before.attentionItems, after.attentionItems);
		writeQueueMetadata(db, before, after, this.options.now ?? Date.now);
	}
}

function cloneMap<V extends object>(source: ReadonlyMap<string, V>): Map<string, V> {
	const copy = new Map<string, V>();
	for (const [key, value] of source) copy.set(key, { ...value });
	return copy;
}

function cloneNotificationState(state: TrackerNotificationState): TrackerNotificationState {
	const callbacks = new Map<
		string,
		TrackerNotificationState['callbacks'] extends Map<string, infer V> ? V : never
	>();
	for (const [key, row] of state.callbacks) callbacks.set(key, { ...row, events: [...row.events] });
	const outbox = new Map<
		string,
		TrackerNotificationState['outbox'] extends Map<string, infer V> ? V : never
	>();
	for (const [key, row] of state.outbox)
		outbox.set(key, { ...row, payload: globalThis.structuredClone(row.payload) });
	const attention = new Map<
		string,
		TrackerNotificationState['attention'] extends Map<string, infer V> ? V : never
	>();
	for (const [key, row] of state.attention)
		attention.set(key, row.status === 'sent' ? row : { ...row });
	return {
		...state,
		callbacks,
		reminders: cloneMap(state.reminders),
		flags: cloneMap(state.flags),
		outbox,
		attention,
		attentionItems: cloneMap(state.attentionItems),
		inFlight: state.inFlight ? globalThis.structuredClone(state.inFlight) : undefined
	};
}

export type { TrackerNotificationQueueOptions } from './TrackerNotificationQueueRepository.types';
