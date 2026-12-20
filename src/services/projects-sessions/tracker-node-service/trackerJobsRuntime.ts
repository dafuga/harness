// @harness-uid u_gvqtr5mdwv
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { TrackerSupervisorService } from '../TrackerSupervisorService';
import { defaultDetachedCheckPort } from '../tracker-supervisor-service/detachedCheckPort';
import { runTrackerJobs, trackerJobsLease } from './trackerJobsLease';
import { recordTrackerStartOutcome, runMacStartPermits } from './trackerMacStartPermits';

export function trackerJobsRuntime(
	data: TrackerNativeRuntimeService,
	options: TrackerNativeRuntimeOptions,
	onError: (name: string, error: unknown) => void
) {
	const { jobs, links } = options;
	if (!jobs) return jobs;
	const link = links?.[0];
	if (
		data.role !== 'spoke' ||
		data.store.node !== 'daniel-primary-mbp' ||
		!link?.nodeScoped ||
		links?.length !== 1 ||
		link.link === 'peer'
	)
		throw new TypeError('Invalid Tracker jobs owner');
	// Keep repeated item scans off disk while the primary renews its 30s lease.
	// This connection-local target grows on demand and leaves durability unchanged.
	data.store.database.exec('PRAGMA cache_size = -65536');
	const lease = trackerJobsLease(data, link, data.now, options.requestedJobs);
	const detachedChecks = defaultDetachedCheckPort(data.store.node);
	let active: ((path: string) => TrackerNativeRuntimeService | undefined) | undefined;
	const start: Parameters<typeof runTrackerJobs>[2] = async (term) => {
		const db = fencedDatabase(data.store.database, term.valid);
		const record = recordTrackerStartOutcome(data, link, lease.owner, term);
		const runtime = new TrackerNativeRuntimeService(db, {
			...jobs((job) => term.grants.has(job)),
			guardDispatch: (dispatch) => guardStarts(dispatch, record)
		});
		const supervisor = new TrackerSupervisorService(runtime, {
			detachedChecks,
			onError,
			admitted: term.valid,
			ownsJob: (job) => term.grants.has(job)
		});
		const unsubscribe = runtime.store.subscribe(() => data.kickLinks());
		active = (path) => (term.valid() && allowedRoute(path, term.grants) ? runtime : undefined);
		const relay =
			term.grants.has('starts') && (runtime.permitDue || runtime.permitAutomatic)
				? runMacStartPermits(data, runtime, { link, owner: lease.owner, term }, onError)
				: undefined;
		try {
			await Promise.all([supervisor.run(term.signal), ...(relay ? [relay] : [])]);
		} finally {
			active = undefined;
			unsubscribe();
		}
	};
	return {
		current: (path: string) => active?.(path),
		run: (signal: AbortSignal) =>
			runTrackerJobs(lease, signal, start, (error) => onError('jobs', error))
	};
}

/** Async completions keep their original term. Never let a later grant revive an old handle. */
function fencedDatabase(db: SqliteDatabase, valid: () => boolean): SqliteDatabase {
	function check() {
		if (!valid()) throw new DOMException('Tracker jobs lease lost', 'AbortError');
	}
	return {
		get inTransaction() {
			return db.inTransaction;
		},
		get isTransaction() {
			return db.isTransaction;
		},
		close() {
			throw new TypeError('The spoke owns the journal');
		},
		exec(sql) {
			if (!/^ROLLBACK\b/i.test(sql.trim())) check();
			return db.exec(sql);
		},
		prepare(sql) {
			check();
			const statement = db.prepare(sql);
			return {
				run(...args) {
					check();
					return statement.run(...args);
				},
				all(...args) {
					check();
					return statement.all(...args);
				},
				get(...args) {
					check();
					return statement.get(...args);
				}
			};
		}
	};
}

const routes = new Map([
	['coordination/claim', 'claims'],
	['coordination/landing', 'landing'],
	['outgoing-drafts', 'drafts'],
	['backup', 'backup'],
	['phone-replica', 'phone-replica'],
	['review', 'reviews'],
	['jobs', 'recurring'],
	['watchdog', 'chief'],
	['messages', 'chief'],
	['autolaunch', 'starts'],
	['stop', 'starts']
]);

function allowedRoute(path: string, grants: ReadonlyMap<string, number>) {
	const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
	const job = routes.get(parts.slice(0, 2).join('/')) ?? routes.get(parts[0]);
	// Starts may forward coordination requests. Each local authority still needs its own grant.
	return (
		!job || grants.has(job) || ((job === 'claims' || job === 'landing') && grants.has('starts'))
	);
}

function guardStarts(
	dispatch: NonNullable<TrackerNativeRuntimeOptions['dispatch']>,
	record: ReturnType<typeof recordTrackerStartOutcome>
): NonNullable<TrackerNativeRuntimeOptions['dispatch']> {
	const { runner } = dispatch;
	return {
		...dispatch,
		runner: {
			...runner,
			async start(reservation, signal, instructions) {
				const { item_id, auto_token, launch_source, attempt } = reservation.run;
				if (launch_source !== 'manual') {
					const outcome = await record(item_id, auto_token, signal, attempt);
					if (outcome.status === 'duplicate')
						throw new Error(
							`Tracker start duplicate: attempt ${attempt} already recorded by ${outcome.recordedBy}`
						);
					if (outcome.status === 'denied')
						throw new Error(`Tracker start lease denied: ${outcome.reason}`);
				}
				signal.throwIfAborted();
				return runner.start(reservation, signal, instructions);
			}
		}
	};
}
