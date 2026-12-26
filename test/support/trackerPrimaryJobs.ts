import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { expect, vi } from 'vitest';
import { phaseFiveFixture } from '../../packages/tracker-hub/test/support/phaseFiveFixture';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSupervisorService } from '../../src/services/projects-sessions/TrackerSupervisorService';
import type { TrackerSpokeRequest } from '../../src/services/projects-sessions/TrackerSpokeSyncService.types';
import * as leases from '../../src/services/projects-sessions/tracker-node-service/trackerJobsLease';
import { loadTrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { trackerNodeRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeRuntime';
import { trackerJobsRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerJobsRuntime';
import { authority, node, scheduledJobs, secret, synced } from './trackerJobsAuthority';
import { landingJobs } from './trackerLandingAuthority';

/** A primary spoke that can acquire the Mac jobs lease from a MOCK hub. */
export async function primaryJobsFixture() {
	const f = phaseFiveFixture({ mock: true });
	const hub = authority(f.now);
	hub.disabled.add('landing');
	hub.disabled.add('claims');
	const data = await synced(f.now);
	const stop = new AbortController();
	const errors = vi.fn();
	const options = landingJobs(f, hub.link);
	options.jobs = scheduledJobs(options.jobs, f.now);
	const jobs = trackerJobsRuntime(data.runtime, options, errors);
	if (!jobs) throw new Error('Missing jobs');
	expect(data.runtime.store.database.prepare('PRAGMA cache_size').get()).toEqual({
		cache_size: -65536
	});
	return { f, hub, data, stop, errors, jobs };
}

export async function racingProcesses() {
	const f = phaseFiveFixture({ mock: true });
	const hub = authority(f.now);
	const data = await synced(f.now);
	const process = () => leases.trackerJobsLease(data.runtime, hub.link, f.now);
	const refresh = (client: ReturnType<typeof process>) => client.refresh(data.signal);
	return { f, hub, data, process, a: process(), b: process(), refresh };
}

export function primaryConfigLoader(root: string) {
	const path = join(root, 'node.json');
	const syncSecretFile = join(root, 'key');
	writeFileSync(syncSecretFile, secret, { mode: 0o600 });
	return (overrides: object = {}) => {
		const config = {
			version: 1,
			node,
			role: 'spoke',
			jobs: true,
			syncSecretFile,
			apiPort: 41234,
			database: join(root, 'db'),
			legacyFenceFile: join(root, 'fence'),
			upstream: { url: 'https://fixture.invalid', nodeScoped: true },
			hostEffects: { mode: 'held' },
			...overrides
		};
		writeFileSync(path, JSON.stringify(config), { mode: 0o600 });
		return trackerNodeRuntime(loadTrackerNodeConfig(path));
	};
}

export type ReportedMachineSample = {
	node?: string;
	runner?: { enabled?: boolean; last_tick_at?: string | null; active?: number };
};

function telemetrySpokeLink(
	hub: ReturnType<typeof authority>,
	now: () => number,
	reported: ReportedMachineSample[]
) {
	const peer = () => ({
		node: 'dcnuc3',
		at: new Date(now()).toISOString(),
		runner: { enabled: true, last_tick_at: new Date(now()).toISOString(), active: 2 }
	});
	let pulled = false;
	return {
		secret,
		nodeScoped: true,
		now,
		async transport(request: TrackerSpokeRequest, signal: AbortSignal) {
			if (request.pathAndQuery === '/sync/machine') {
				const body = JSON.parse(request.body!) as { sample?: ReportedMachineSample };
				if (body.sample) reported.push(body.sample);
				return { ok: true, machines: [peer(), ...(body.sample ? [body.sample] : [])] };
			}
			if (request.pathAndQuery.startsWith('/sync/pull')) {
				if (!pulled) {
					pulled = true;
					return { db_id: 'test-authority', hub: 'fixture-hub', ops: [], max: 0, last: 0 };
				}
				await once(signal, 'abort');
				throw signal.reason;
			}
			return hub.link.transport(request);
		}
	};
}

/** Full primary spoke supervisor whose outer spoke and inner jobs share one hub `/sync/machine` log. */
export function primaryJobsTelemetryFixture() {
	const f = phaseFiveFixture({ mock: true });
	const hub = authority(f.now);
	const db = new DatabaseSync(':memory:');
	const stop = new AbortController();
	const errors = vi.fn();
	const reported: ReportedMachineSample[] = [];
	const link = telemetrySpokeLink(hub, f.now, reported);
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'spoke',
		now: f.now,
		hostEffectsHeld: true,
		links: [link]
	});
	const jobsFactory = scheduledJobs(
		(ownsJob) => ({
			node,
			role: 'hub',
			now: f.now,
			ownsJob,
			fleetLinks: [link],
			notification: { ...f.options, queue: f.queue }
		}),
		f.now
	);
	const jobs = trackerJobsRuntime(
		runtime,
		{ node, role: 'spoke', links: [link], jobs: jobsFactory },
		errors
	);
	if (!jobs) throw new Error('Missing jobs');
	const service = new TrackerSupervisorService(runtime, {
		jobs,
		intervalMs: 10,
		now: f.now,
		onError: errors
	});
	return { f, hub, db, runtime, jobs, service, stop, errors, reported };
}
