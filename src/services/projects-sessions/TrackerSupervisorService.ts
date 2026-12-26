// @harness-uid u_46eur7qage
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerNativeRuntimeService } from './TrackerNativeRuntimeService';
import type {
	TrackerSupervisorOptions,
	TrackerSupervisorWorker
} from './TrackerSupervisorService.types';
import { batchTrackerLaunchEvents } from './tracker-native-runtime-service/trackerLaunchEventBatch';
import { backfillDetachedChecks } from './tracker-native-runtime-service/trackerDetachedCheckStore';
import { sweepApprovalWaits } from './tracker-native-runtime-service/trackerApprovalWaits';
import { sweepDependencyWaits } from './tracker-native-runtime-service/trackerDependencyWaits';
import { sweepCheckHandoffs } from './tracker-native-runtime-service/trackerCheckHandoffSweep';
import { sweepDetachedChecks } from './tracker-supervisor-service/detachedCheckRecheck';
import { releaseTrackerDependencies } from './tracker-supervisor-service/releaseTrackerDependencies';
import { recheckSharedCheckDependencies } from './tracker-supervisor-service/sharedCheckDependencyRecheck';
import { trackerSupervisorStatus } from './tracker-supervisor-service/trackerSupervisorStatus';
import { assertTrackerLegacyRollbackSafe } from './tracker-supervisor-service/assertTrackerLegacyRollbackSafe';
import { trackerHubChiefDelivery } from './tracker-native-runtime-service/trackerHubChiefMessages';
import { publishApprovedReviews } from './tracker-native-runtime-service/trackerChiefReviewQueue';
import { electronGuard } from './tracker-native-runtime-service/electronGuard';

/** Owns one node's workers and drains in-flight work before returning database ownership. */
export class TrackerSupervisorService {
	private running = false;
	private readonly startedAt: string;

	constructor(
		private readonly runtime: TrackerNativeRuntimeService,
		private readonly options: TrackerSupervisorOptions = {}
	) {
		this.startedAt = new Date((options.now ?? Date.now)()).toISOString();
	}

	jobRuntime(path: string) {
		const { jobs } = this.options;
		if (jobs === undefined) return this.runtime;
		return jobs ? jobs.current(path) : undefined;
	}

	status() {
		// Sync stays on the spoke. Only the current starts owner can report dispatch ticks.
		return trackerSupervisorStatus(this.runtime, this.startedAt, this.options.views?.(), {
			scheduler: this.jobRuntime('/autolaunch')?.scheduler,
			fleet: this.jobRuntime('/status')
		});
	}

	assertLegacyRollbackSafe(): void {
		if (this.running)
			throw new DOMException(
				'Stop and drain the native Tracker workers before checking rollback',
				'InvalidStateError'
			);
		assertTrackerLegacyRollbackSafe(this.runtime.store.database);
	}

	async run(signal: AbortSignal): Promise<void> {
		if (this.running) throw new TypeError('Tracker supervisor is already running');
		if (signal.aborted) return;
		this.running = true;
		const controller = new AbortController();
		const lifetime = AbortSignal.any([signal, controller.signal]);
		const workers = [
			this.runtime.runLinks(lifetime),
			...(this.options.jobs ? [this.options.jobs.run(lifetime)] : []),
			...this.workers().map(([name, tick]) => this.poll(name, tick, lifetime))
		];
		try {
			await Promise.all(workers);
		} finally {
			controller.abort();
			await Promise.allSettled(workers);
			await this.runtime.recurring?.drain();
			this.running = false;
		}
	}

	private async poll(
		name: TrackerSupervisorWorker,
		tick: (signal: AbortSignal) => Promise<void>,
		signal: AbortSignal
	): Promise<void> {
		while (!signal.aborted) {
			try {
				if (this.options.admitted && !this.options.admitted()) return;
				await tick(signal);
			} catch (error) {
				if (!signal.aborted) this.options.onError?.(name, error);
			}
			await delay(this.options.intervalMs ?? 5_000, undefined, { signal }).catch(() => {});
		}
	}

	private workers() {
		const { scheduler, notifications, recurring, telemetry, watchdog, backups } = this.runtime;
		// The jobs runtime publishes the primary's runner while it holds the lease.
		const spokeTelemetry = async (signal: AbortSignal) => {
			if (this.jobRuntime('/')?.telemetry) return;
			await telemetry?.(signal);
		};
		const ticks = {
			...jobWorkers(this.runtime, this.options),
			...dependencyReleaseWorker(this.runtime, this.options),
			...checkHandoffWorker(this.runtime),
			...sharedCheckRecheckWorker(this.runtime, this.options),
			...detachedCheckWorker(this.runtime, this.options),
			...(telemetry && { telemetry: this.options.jobs ? spokeTelemetry : telemetry }),
			...(backups.service && { backup: () => backups.service!.tick() }),
			...webPushWorker(this.runtime),
			...(watchdog && { watchdog: watchdog.tick, electron: electronGuard() }),
			...(scheduler && { dispatch: (signal: AbortSignal) => scheduler.tick(signal) }),
			...(recurring && { recurring: (signal: AbortSignal) => recurring.tick(signal) }),
			...((scheduler ?? notifications) && {
				notifications: async () => {
					if (this.options.ownsJob?.('chief') !== false) batchTrackerLaunchEvents(this.runtime);
					await notifications?.tick();
				}
			}),
			...githubWorkers(this.runtime),
			...this.options.ticks
		};
		return Object.entries(ticks) as [
			TrackerSupervisorWorker,
			(signal: AbortSignal) => Promise<void>
		][];
	}
}

const idleDependencySweepMs = 30_000;

function dependencyWatermark(store: TrackerNativeRuntimeService['store']): string {
	const row = store.database
		.prepare(
			"SELECT (SELECT count(*) FROM runs WHERE state <> 'finished') AS live, (SELECT coalesce(max(id), 0) FROM runs) AS max_id"
		)
		.get() as { live?: number; max_id?: number } | undefined;
	return `${store.maxSeq()}:${row?.live ?? 0}:${row?.max_id ?? 0}`;
}

function dependencyReleaseWorker(
	{ role, store, now }: TrackerNativeRuntimeService,
	{ ownsJob }: TrackerSupervisorOptions
) {
	if (role !== 'hub') return false;
	let lastWatermark = '';
	let lastSweepAt = -Infinity;
	return {
		'dependency-release': async () => {
			const watermark = dependencyWatermark(store);
			const at = now();
			if (watermark === lastWatermark && at - lastSweepAt < idleDependencySweepMs) return;
			lastWatermark = watermark;
			lastSweepAt = at;
			releaseTrackerDependencies(store);
			sweepDependencyWaits(store);
			if (ownsJob?.('chief') !== false) sweepApprovalWaits(store);
			backfillDetachedChecks(store);
		}
	};
}

function checkHandoffWorker({ role, store, now }: TrackerNativeRuntimeService) {
	return (
		role === 'hub' && {
			'check-handoff': async () => {
				sweepCheckHandoffs(store, now());
			}
		}
	);
}

function detachedCheckWorker(
	{ role, store, now }: TrackerNativeRuntimeService,
	{ detachedChecks }: TrackerSupervisorOptions
) {
	return (
		role === 'hub' &&
		detachedChecks && {
			'detached-check': async (signal: AbortSignal) => {
				await sweepDetachedChecks(store, detachedChecks, { now, signal });
			}
		}
	);
}

function sharedCheckRecheckWorker(
	{ role, store, now }: TrackerNativeRuntimeService,
	{ sharedCheckRecheck }: TrackerSupervisorOptions
) {
	return (
		role === 'hub' &&
		sharedCheckRecheck && {
			'shared-check-recheck': async (signal: AbortSignal) => {
				await recheckSharedCheckDependencies(store, sharedCheckRecheck, { now, signal });
			}
		}
	);
}

/** GitHub intake and Wayfinder map counts share the adapter's provider and owning node. */
function githubWorkers({ adapter, maps }: TrackerNativeRuntimeService) {
	return {
		...(adapter && { adapter: (signal: AbortSignal) => adapter.tick(signal) }),
		...(maps && { maps: async (signal: AbortSignal) => void (await maps.tick(signal)) })
	};
}

function ignoreExpiryWorker({ ignoreExpiry }: TrackerNativeRuntimeService) {
	return ignoreExpiry && { 'ignore-expiry': async () => ignoreExpiry() };
}

function chiefReviewWorker({ role, store, now }: TrackerNativeRuntimeService) {
	return role === 'hub' && { 'chief-review': async () => publishApprovedReviews(store, now()) };
}

/** On the hub: tells Daniel's browsers about open decisions. */
function webPushWorker({ webPush }: TrackerNativeRuntimeService) {
	return webPush && { web_push: () => webPush.tick() };
}

/** On the hub: sends Chief of Staff's Hub messages through its notification channel. */
function chiefMessageWorker(runtime: TrackerNativeRuntimeService) {
	if (runtime.role !== 'hub') return undefined;
	const { store, now, notifications } = runtime;
	return trackerHubChiefDelivery({ store, now, channel: () => notifications?.chiefChannel() });
}

function jobWorkers(runtime: TrackerNativeRuntimeService, { ownsJob }: TrackerSupervisorOptions) {
	const messages = ownsJob?.('chief') !== false && chiefMessageWorker(runtime);
	return {
		...(ownsJob?.('ignore-expiry') !== false && ignoreExpiryWorker(runtime)),
		...(ownsJob?.('reviews') !== false && chiefReviewWorker(runtime)),
		...(messages && { messages })
	};
}
