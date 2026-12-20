import { expect, vi } from 'vitest';
import { phaseFiveFixture } from '../../packages/tracker-hub/test/support/phaseFiveFixture';
import { trackerJobsRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerJobsRuntime';
import { authority, scheduledJobs, synced } from './trackerJobsAuthority';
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
