// @harness-uid u_bl6xl2h4a3
import { statfsSync } from 'node:fs';
import {
	trackerCloudHold,
	isHaikuModel
} from '../../../utils/projects-sessions/trackerCloudEligibility';
import {
	type TrackerDispatchItem,
	type TrackerDispatchPolicy,
	type TrackerLaunchIntent,
	type TrackerLaunchRung
} from '../../agents-providers/TrackerDispatcherService.types';
import {
	canonicalNode,
	trackerCloudNode
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerHostLaunchConfig,
	TrackerHostRepository
} from './nativeTrackerHostEffects.types';
import type { TrackerHostTarget } from './trackerHostLaunch.types';
import { trackerRouteBackend } from './trackerHostLaunchPort';
import { trackerProviderHold } from './trackerProviderHolds';

export const slotRunsWhere = `WHERE (r.state IN ('running','verifying')
	OR (r.state = 'queued' AND json_extract(m.v, '$.dispatch_at') IS NOT NULL))`;

const localSlotRuns = `FROM runs r
	LEFT JOIN meta m ON m.k = 'harness_dispatch_run:' || r.id
	LEFT JOIN items i ON i.id = r.item_id
	${slotRunsWhere}
	AND coalesce(r.launch_target, '') <> 'claude-cloud'`;

const cloudSlotRuns = `FROM runs r
	LEFT JOIN meta m ON m.k = 'harness_dispatch_run:' || r.id
	${slotRunsWhere}
	AND r.launch_target = 'claude-cloud'`;

export { localSlotRuns as slotRuns };

export function isCloudTarget(
	target: string | null | undefined,
	policy: Pick<TrackerDispatchPolicy, 'resolveHost'> = {}
): boolean {
	return Boolean(target && canonicalNode(target, policy) === trackerCloudNode);
}

export function occupiedCloudSlots(store: TrackerPersistenceService, haikuOnly = false): number {
	const haikuFilter = haikuOnly ? `AND lower(coalesce(r.model, '')) LIKE '%haiku%'` : '';
	const { count } = store.database
		.prepare(`SELECT count(*) AS count ${cloudSlotRuns} ${haikuFilter}`)
		.get() as { count: number };
	return count;
}

function cloudLimits(config: TrackerHostLaunchConfig) {
	const cloud = 'managed' in config ? config.cloud : undefined;
	return {
		cloud,
		maxConcurrent: cloud?.maxConcurrent ?? 5,
		haikuMaxConcurrent: cloud?.haikuMaxConcurrent ?? 5
	};
}

export function cloudHostConfigured(config: TrackerHostLaunchConfig): boolean {
	return 'managed' in config && Boolean(config.cloud?.enabled) && Boolean(config.managed.native?.claude);
}

export function trackerCloudCapacity(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	now: number = Date.now()
) {
	const { maxConcurrent, haikuMaxConcurrent } = cloudLimits(config);
	if (!cloudHostConfigured(config) || trackerProviderHold(store, 'claude', now)) {
		return { enabled: false, maxConcurrent, haikuMaxConcurrent, freeSlots: 0, haikuFreeSlots: 0 };
	}
	const freeSlots = Math.max(0, maxConcurrent - occupiedCloudSlots(store, false));
	const haikuFree = Math.max(0, haikuMaxConcurrent - occupiedCloudSlots(store, true));
	return {
		enabled: true,
		maxConcurrent,
		haikuMaxConcurrent,
		freeSlots,
		haikuFreeSlots: Math.min(freeSlots, haikuFree)
	};
}

export function cloudAdmissionHold(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	input: {
		item: TrackerDispatchItem;
		intent: TrackerLaunchIntent;
		rung: TrackerLaunchRung | null;
		route: TrackerHostTarget;
		now: number;
	}
): string | null {
	const staticHold = staticCloudHold(config, input);
	if (staticHold) return staticHold;
	return runtimeCloudHold(store, config, input.rung, input.now);
}

function staticCloudHold(
	config: TrackerHostLaunchConfig,
	{
		item,
		intent,
		rung,
		route
	}: {
		item: TrackerDispatchItem;
		intent: TrackerLaunchIntent;
		rung: TrackerLaunchRung | null;
		route: TrackerHostTarget;
	}
): string | null {
	if (!cloudHostConfigured(config)) return 'Claude cloud launches are not configured on this host';
	if (!('repo' in route)) return 'Claude cloud launches require an approved single-repo checkout';
	if (rung && rung.cli !== 'claude') return 'claude-cloud only supports Claude models';
	return trackerCloudHold(
		{ ...item, repo: item.repo ?? route.repo },
		{ requireFlag: intent.source !== 'manual' }
	);
}

function runtimeCloudHold(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	rung: TrackerLaunchRung | null,
	now: number
): string | null {
	const quotaHold = trackerProviderHold(store, 'claude', now);
	if (quotaHold) return quotaHold;
	const capacity = trackerCloudCapacity(store, config, now);
	if (capacity.freeSlots <= 0) return 'Claude cloud session cap reached';
	const haiku = rung ? isHaikuModel(rung.model) : false;
	return haiku && capacity.haikuFreeSlots <= 0
		? 'Claude cloud Haiku session cap reached'
		: null;
}

export function chooseCloudHost(
	config: TrackerHostLaunchConfig,
	route: TrackerHostTarget | undefined,
	item: TrackerDispatchItem,
	source: string
): { node: string | null; why: string } {
	if (!cloudHostConfigured(config) || !route || !('repo' in route))
		return { node: null, why: 'Claude cloud launch is not configured or has no approved repository' };
	const hold = trackerCloudHold(
		{ ...item, repo: item.repo ?? route.repo },
		{ requireFlag: source !== 'manual' }
	);
	return hold
		? { node: null, why: hold }
		: { node: trackerCloudNode, why: 'approved Claude cloud execution' };
}

export function adapterProjectCapacity(
	config: TrackerHostLaunchConfig,
	repositories: ReadonlyMap<string, TrackerHostRepository>
) {
	const projects: Record<string, { freePct: number; freeGB: number }> = {};
	if (!('managed' in config)) return projects;
	for (const [project, route] of repositories) {
		if (!canAdvertiseAdapterRoute(config.managed, route)) continue;
		try {
			const disks = [statfsSync(route.repo), statfsSync(config.managed.stateDirectory)];
			projects[project] = {
				freeGB: Math.floor(Math.min(...disks.map(({ bavail, bsize }) => (bavail * bsize) / 1e9))),
				freePct: Math.floor(Math.min(...disks.map(({ bavail, blocks }) => (100 * bavail) / blocks)))
			};
		} catch {
			// A host without its checkout or worktree filesystem cannot take the task.
		}
	}
	return projects;
}

function canAdvertiseAdapterRoute(
	config: Extract<TrackerHostLaunchConfig, { managed: unknown }>['managed'],
	route: TrackerHostRepository
) {
	return trackerRouteBackend(route) === 'native'
		? process.platform === (route.platform === 'macos' ? 'darwin' : 'linux') &&
				Boolean(config.native)
		: process.platform === 'linux' && Boolean(config.docker);
}
