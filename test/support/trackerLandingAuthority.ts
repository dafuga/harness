import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';
import type { phaseFiveFixture } from '../../packages/tracker-hub/test/support/phaseFiveFixture';
import { node, type authority } from './trackerJobsAuthority';
import { TrackerSyncAuthService } from '../../src/services/networking-security/TrackerSyncAuthService';
import { trackerAreaCommands } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerAreaCommands';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { trackerLandingAuthority } from '../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import type { LandingRequest } from '../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';
import type { TrackerSpokeRequest } from '../../src/services/projects-sessions/TrackerSpokeSyncService.types';

export async function contestedLanding(
	store: TrackerPersistenceService,
	port: ReturnType<typeof trackerLandingAuthority>,
	candidate: LandingRequest
) {
	const secret = 'synthetic-test-landing-link';
	const auth = new TrackerSyncAuthService(secret);
	const primaryQueue = trackerAreaCommands(store, {
		node: store.node,
		role: 'hub',
		ownsJob: (job) => job === 'starts' || job === 'claims',
		fleetLinks: [
			{
				secret,
				nodeScoped: true,
				async transport(request) {
					expect(request.pathAndQuery).toBe('/sync/landing');
					expect(auth.verify(request, request.headers.authorization)).toBe(true);
					expect(request.headers['x-tracker-node']).toBe(store.node);
					return port(JSON.parse(request.body!), store.node);
				}
			}
		]
	}).commands.landing;
	const competing = {
		repo: candidate.repo,
		id: 'fixture456',
		pr: 456,
		ticket: randomUUID(),
		action: 'wait'
	};
	expect(port(competing, 'harbor-mbp-2').allowed).toBe(true);
	expect((await primaryQueue({ ...candidate, action: 'wait' })).allowed).toBe(false);
	expect(port({ ...competing, action: 'release' }, 'harbor-mbp-2').allowed).toBe(true);
	await primaryQueue({ ...candidate, action: 'release' });
	return primaryQueue;
}
function landingLink(now: () => number) {
	return {
		secret: 'synthetic-test-landing-link',
		nodeScoped: true,
		now,
		async transport(request: TrackerSpokeRequest) {
			if (request.pathAndQuery === '/sync/machine') return { ok: true, machines: [] };
			expect(request.pathAndQuery).toBe('/sync/landing');
			return { allowed: true, reason: 'remote receipt lookup' };
		}
	};
}
export function receiptLookup() {
	return new Request('http://mock.test/coordination/landing', {
		method: 'POST',
		body: JSON.stringify({
			action: 'lookup-receipt',
			ticket: randomUUID(),
			repo: 'fixture/project',
			base: '1'.repeat(40),
			tree: '2'.repeat(40),
			mode: 'focused'
		})
	});
}

export function landingJobs(
	f: ReturnType<typeof phaseFiveFixture>,
	link: ReturnType<typeof authority>['link']
): TrackerNativeRuntimeOptions {
	return {
		node,
		role: 'spoke',
		links: [link],
		jobs: (ownsJob) => ({
			node,
			role: 'hub',
			now: f.now,
			ownsJob,
			fleetLinks: [landingLink(f.now)],
			notification: { ...f.options, queue: f.queue }
		})
	};
}
