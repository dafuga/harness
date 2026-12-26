// @harness-uid u_46eur7qage
import type { z } from 'zod';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import {
	canonicalNode,
	trackerFleetNodes
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerMachineSummary } from '../tracker-machine-service/trackerMachineSummary';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { trackerRunnerSample } from '../tracker-native-runtime-service/nativeTrackerLinks';
import {
	machineOffline,
	trackerMachineSamples,
	trackerRequestWaits
} from '../tracker-native-runtime-service/trackerLaunchWait';
import type { TrackerSupervisorViews } from '../TrackerSupervisorService.types';

type StatusSource =
	| TrackerNativeRuntimeService['scheduler']
	| {
			scheduler?: TrackerNativeRuntimeService['scheduler'];
			fleet?: TrackerNativeRuntimeService;
	  };

function resolveStatusSource(runtime: TrackerNativeRuntimeService, source?: StatusSource) {
	if (!source) return { scheduler: runtime.scheduler, fleet: runtime, machines: runtime.machines };
	if ('runnerStatus' in source)
		return { scheduler: source, fleet: runtime, machines: runtime.machines };
	const active = source.fleet;
	return {
		scheduler: source.scheduler,
		fleet: active?.fleetSamples?.().length ? active : runtime,
		machines: active?.machines ?? runtime.machines
	};
}

export function trackerSupervisorStatus(
	runtime: TrackerNativeRuntimeService,
	startedAt: string,
	views?: Partial<TrackerSupervisorViews>,
	source?: StatusSource
) {
	const { store, role, sync } = runtime;
	const { database } = store;
	const hub = role === 'hub';
	const { scheduler, fleet, machines } = resolveStatusSource(runtime, source);
	return {
		node: store.node,
		role,
		pid: process.pid,
		started_at: startedAt,
		db_id: store.dbId,
		ops: store.maxSeq(),
		...trackerStatusDefaults(runtime, hub),
		autolaunch: trackerAutolaunchStatus(fleet, scheduler),
		machines: machines.rows().map(trackerMachineSummary),
		sync: hub
			? { hub: sync ? 'configured' : 'disabled (no secret)', peers_last_seen: sync?.peers() ?? {} }
			: runtime.spokeStatus(),
		...views,
		deliveries: deliveryCounts(database),
		active_reminders: count(database, "SELECT count(*) AS n FROM reminders WHERE status = 'active'")
	};
}

function trackerStatusDefaults(runtime: TrackerNativeRuntimeService, hub: boolean) {
	const notification = runtime.notifications?.status();
	return {
		chief_of_staff: notification?.chiefOfStaff ?? 'not configured',
		backup: trackerBackupsStatus(runtime, hub),
		webhook: notification?.webhook ?? defaultWebhookStatus(hub),
		jobs: trackerJobsStatus(runtime),
		adapters: runtime.adapter?.status() ?? { runner: null, active: false },
		quiet_hours: null
	};
}

function trackerBackupsStatus({ backups }: TrackerNativeRuntimeService, hub: boolean) {
	if (backups.service) return backups.service.status();
	return {
		enabled: false,
		note: hub ? 'native backups are not enabled on this hub' : 'only the hub takes backups'
	};
}

function defaultWebhookStatus(hub: boolean) {
	return {
		sender: false,
		note: hub ? 'webhook sender is disabled' : 'only the hub sends webhook events'
	};
}

function trackerJobsStatus({ store, recurring }: TrackerNativeRuntimeService) {
	return (
		recurring?.status() ?? {
			enabled: false,
			jobs: exists(store.database, 'box_jobs')
				? count(store.database, 'SELECT count(*) AS n FROM box_jobs')
				: 0,
			running: [],
			queued: 0
		}
	);
}

function trackerAutolaunchStatus(
	runtime: TrackerNativeRuntimeService,
	scheduler: TrackerNativeRuntimeService['scheduler']
) {
	const runs = activeRunCounts(runtime.store.database);
	const now = runtime.now();
	const samples = trackerMachineSamples(runtime);
	const status = scheduler?.status(0);
	const allRequests = status?.stuck ?? [];
	const stuck = allRequests.filter((item) => now - Date.parse(item.requested_at) >= 300_000);
	return {
		enabled: status?.enabled ?? false,
		stuck: stuck.map((item) => {
			if (item.reason !== 'ready but has not started') return item;
			const sample = samples.get(canonicalNode(item.computer, {}));
			const runner = trackerRunnerSample.safeParse(sample?.runner).data;
			const reason = machineOffline(sample?.at, now) ? undefined : runner?.waiting?.[item.id];
			return reason ? { ...item, reason } : item;
		}),
		active_runs: runs.active,
		...trackerRequestWaits(runtime, allRequests, scheduler),
		computers: trackerFleetHealth(runtime, runs.started, { now, samples, scheduler })
	};
}

function activeRunCounts(database: SqliteDatabase) {
	if (!exists(database, 'runs')) return { active: 0, started: 0 };
	return database
		.prepare(
			`SELECT count(*) AS active,
		count(CASE WHEN state IN ('running','verifying') THEN 1 END) AS started
		FROM runs WHERE state IN ('queued','running','verifying')`
		)
		.get() as {
		active: number;
		started: number;
	};
}

function trackerFleetHealth(
	runtime: TrackerNativeRuntimeService,
	startedRuns: number,
	{
		now,
		samples,
		scheduler
	}: {
		now: number;
		scheduler: TrackerNativeRuntimeService['scheduler'];
		samples: ReturnType<typeof trackerMachineSamples>;
	}
) {
	const { store, fleetSamples } = runtime;
	const localRunner: z.infer<typeof trackerRunnerSample> = scheduler?.runnerStatus() ?? {
		enabled: false
	};
	const nodes = new Set([...trackerFleetNodes, ...samples.keys(), store.node]);
	return [...nodes].map((computer) => {
		const local = computer === store.node;
		const sample = samples.get(computer);
		const runner = local ? localRunner : trackerRunnerSample.safeParse(sample?.runner).data;
		const offline = !local && Boolean(fleetSamples) && machineOffline(sample?.at, now);
		return {
			computer,
			state: offline ? 'offline' : fleetRunnerState(runner, now),
			...fleetRunnerDetails(runner, local ? startedRuns : runner?.active)
		};
	});
}

function fleetRunnerDetails(
	{
		last_tick_at = null,
		last_error = null,
		waiting_on = null
	}: z.infer<typeof trackerRunnerSample> = {},
	active: number | null | undefined
) {
	return { last_tick_at, last_error, waiting_on, active_runs: active ?? null };
}

function fleetRunnerState(runner: z.infer<typeof trackerRunnerSample> | undefined, now: number) {
	if (runner?.enabled == null) return 'unknown';
	if (!runner.enabled) return 'disabled';
	if (runner.last_error) return 'error';
	return runner.last_tick_at && now - Date.parse(runner.last_tick_at) <= 120_000
		? 'polling'
		: 'stale';
}

function deliveryCounts(database: SqliteDatabase) {
	const rows = database
		.prepare('SELECT status, count(*) AS n FROM deliveries GROUP BY status')
		.all() as { status: string; n: number }[];
	return Object.fromEntries(rows.map(({ status, n }) => [status, n]));
}

function count(database: SqliteDatabase, sql: string): number {
	return (database.prepare(sql).get() as { n: number }).n;
}

function exists(database: SqliteDatabase, name: string): boolean {
	return Boolean(
		database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(name)
	);
}
