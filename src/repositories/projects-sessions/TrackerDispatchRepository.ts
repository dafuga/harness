// @harness-uid u_ksy76trvsj
import { trackerManualIntakeProjection } from './TrackerItemReadRepository';
import { trackerBudgetNode } from '../../utils/projects-sessions/trackerCpuBudget';
import {
	createParentResolver,
	queryDispatchCandidates,
	sortDispatchRuns
} from './tracker-dispatch-repository/dispatchPrioritySort';
import type { SqliteDatabase } from '../../core/development-tooling/sqliteTypes';
import type {
	TrackerDispatchDecision,
	TrackerDispatchResult,
	TrackerDispatchSnapshot,
	TrackerDispatchStore,
	TrackerRunReceipt,
	TrackerSessionEvidence
} from '../../services/agents-providers/TrackerDispatcherService.types';
import { canonicalNode } from '../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { launchStartupGrace } from '../../services/agents-providers/tracker-dispatcher-service/runClaim';
import type { TrackerPersistenceService } from '../../services/projects-sessions/TrackerPersistenceService';
import { trackerClockMilliseconds } from '../../utils/projects-sessions/nextTrackerClock';
import type {
	TrackerDispatchCandidate,
	TrackerDispatchRepositoryOptions,
	TrackerDispatchRow
} from './TrackerDispatchRepository.types';
import {
	dispatchItem,
	dispatchLaunchSource,
	hasUnmanagedSession,
	trackerBriefProjection
} from './tracker-dispatch-repository/dispatchItemFields';
import {
	adoptLegacyDispatchRun,
	assertLegacyDispatchRollbackSafe,
	dispatchRunRows,
	legacyDispatchRuns,
	managedDispatchRuns
} from './tracker-dispatch-repository/dispatchRunRows';
import {
	commitDecision,
	dueStartKey,
	retireLegacyRun
} from './tracker-dispatch-repository/dispatchCommit';
import { humanRedoCandidates } from './tracker-dispatch-repository/dispatchHumanRedo';
import {
	commitPreemptedRun,
	findPreemptibleRuns
} from './tracker-dispatch-repository/dispatchPreempt';
import { trackerDispatchControl } from './tracker-dispatch-repository/dispatchLaunchControl';
import { ensureTrackerRunSchema } from './tracker-dispatch-repository/trackerRunSchema';

const previousDueStartKey = 'harness_dispatch_last_due_start';

/** Share legacy run rows and the item journal while serializing native launch decisions. */
export class TrackerDispatchRepository implements TrackerDispatchStore {
	private readonly node: string;
	readonly launches;

	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly options: TrackerDispatchRepositoryOptions = {}
	) {
		this.node = canonicalNode(store.node, options.policy ?? {});
		this.launches = trackerDispatchControl(
			store,
			this.node,
			(id) => this.readSnapshot(id),
			options.now ?? store.now
		);
		ensureTrackerRunSchema(store.database);
	}

	async update(
		itemId: string,
		decide: (snapshot: TrackerDispatchSnapshot) => TrackerDispatchDecision
	): Promise<TrackerDispatchResult> {
		const target = { store: this.store, node: this.node, now: this.options.now ?? this.store.now };
		const read = (id: string) => this.readSnapshot(id);
		return commitDecision(target, { itemId, read }, decide);
	}

	managedRuns(): TrackerRunReceipt[] {
		return managedDispatchRuns(this.store.database, this.node);
	}

	/** Journal writes are synchronous, so no transaction should outlive a tick. */
	rollbackInterruptedWrite(): boolean {
		const database = this.store.database;
		if (!database.inTransaction && !database.isTransaction) return false;
		database.exec('ROLLBACK');
		return true;
	}

	legacyRuns(): TrackerRunReceipt[] {
		const now = (this.options.now ?? this.store.now)();
		return legacyDispatchRuns(this.store.database, this.node, now - launchStartupGrace);
	}

	adoptLegacy(run: TrackerRunReceipt, session: TrackerSessionEvidence): void {
		adoptLegacyDispatchRun(this.store, run, session);
	}

	retireLegacy(run: TrackerRunReceipt): void {
		retireLegacyRun(this.store, run, (this.options.now ?? this.store.now)());
	}

	/** Call after quiescing the native writer, before starting the legacy dispatcher. */
	assertLegacyRollbackSafe(): void {
		assertLegacyDispatchRollbackSafe(this.store.database);
	}

	candidates(): TrackerDispatchCandidate[] {
		return queryDispatchCandidates(this.store.database, {
			budget: trackerBudgetNode(this.node),
			mapPriority: this.options.policy?.mapPriority
		});
	}

	rankRuns(runs: readonly TrackerRunReceipt[]): TrackerRunReceipt[] {
		return sortDispatchRuns(this.store.database, runs, this.options.policy?.mapPriority);
	}

	humanRedoCandidates() {
		return humanRedoCandidates(this.store.database);
	}

	runningForPreemption() {
		return findPreemptibleRuns(this.store, this.node, {
			mapPriority: this.options.policy?.mapPriority,
			resolveParent: createParentResolver(this.store.database)
		});
	}

	preemptRun(run: TrackerRunReceipt, urgentItemId: string): boolean {
		return commitPreemptedRun(this.store, (id) => this.readSnapshot(id), run, {
			node: this.node,
			now: this.options.now ?? this.store.now,
			urgentItemId
		});
	}

	stuckRequests(minimumAge = 300_000) {
		const now = (this.options.now ?? this.store.now)();
		return trackerStuckRequests(this.store.database, { now, minimumAge });
	}

	readSnapshot(itemId: string): TrackerDispatchSnapshot {
		return readDispatchSnapshot(this.store, this.node, this.options, itemId);
	}
}

function readDispatchSnapshot(
	store: TrackerPersistenceService,
	node: string,
	options: TrackerDispatchRepositoryOptions,
	itemId: string
): TrackerDispatchSnapshot {
	const database = store.database;
	const row = database
		.prepare(
			`SELECT i.*, ${dispatchLaunchSource} AS dispatch_source, ${trackerManualIntakeProjection}, ${trackerBriefProjection} FROM items i WHERE i.id = ?`
		)
		.get(itemId) as TrackerDispatchRow | undefined;
	const runs = dispatchRunRows(database, node, itemId);
	const { id } = database
		.prepare(
			"SELECT max(coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'runs'), 0), coalesce((SELECT max(id) FROM runs), 0)) + 1 AS id"
		)
		.get() as { id: number };
	const sessions = options.sessions?.(itemId);
	const lastDueStartAt = store.getMeta(dueStartKey) ?? store.getMeta(previousDueStartKey);
	return {
		item: row ? dispatchItem(row, runs, (options.now ?? store.now)()) : null,
		runs,
		nextRunId: id,
		activeSessionKeys: sessions?.activeSessionKeys,
		openSession: Boolean(sessions?.openSession) || hasUnmanagedSession(database, itemId, options),
		due: options.due?.(),
		lastDueStartAt: lastDueStartAt === null ? undefined : Number(lastDueStartAt)
	};
}

function trackerStuckRequests(
	database: SqliteDatabase,
	{ now, minimumAge }: { now: number; minimumAge: number }
) {
	const pending = database
		.prepare(
			`SELECT i.id, i.title, i.clocks, ((i.needs_daniel = 1 AND i.resolved = 0) OR i.chief_review IS NOT NULL) AS flagged,
		nullif(coalesce(i.launch_target, i.computer), 'auto') AS computer
		FROM items i WHERE i.deleted = 0 AND i.title IS NOT NULL AND i.status IN ('open','in_progress')
		AND i.auto IS NOT NULL AND NOT EXISTS (
			SELECT count(*) FROM (
				SELECT state, started_at FROM runs WHERE item_id = i.id AND auto_token = i.auto
				UNION ALL
				SELECT state, started_at FROM remote_runs WHERE item_id = i.id AND auto_token = i.auto
			)
			HAVING count(started_at) > 0 OR (count(*) > 0 AND count(CASE WHEN state = 'queued' THEN 1 END) = 0)
		)
		ORDER BY i.id`
		)
		.all() as {
		id: string;
		title: string;
		clocks: string;
		computer: string | null;
		flagged: number;
	}[];
	return pending.flatMap(({ clocks, ...item }) => {
		const clock = (JSON.parse(clocks) as { auto?: string }).auto;
		const requested = clock && trackerClockMilliseconds(clock);
		return requested && now - requested >= minimumAge
			? [{ ...item, requested_at: new Date(requested).toISOString() }]
			: [];
	});
}
