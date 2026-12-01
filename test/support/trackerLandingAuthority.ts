import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';
import type { phaseFiveFixture } from '../../packages/tracker-hub/test/support/phaseFiveFixture';
import { node, type authority } from './trackerJobsAuthority';
import { TrackerSyncAuthService } from '../../src/services/networking-security/TrackerSyncAuthService';
import { trackerAreaCommands } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerAreaCommands';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, vi } from 'vitest';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerLandingAuthority } from '../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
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

export function landingQueueFixture(id: string, node = 'hub') {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, node);
	for (const itemId of [id, 'fixture456'])
		store.appendLocal({ itemId, fields: { title: itemId, status: 'open' } });
	let now = 1000;
	return {
		store,
		port: trackerLandingAuthority(store, () => now),
		clock: () => now,
		advance: (elapsed = 130000) => {
			now += elapsed;
		}
	};
}

export function landingGitFixture(
	defaults: { repo: string; base: string; head: string; squash: string; tree: string },
	options: { headSha?: string; treeSha?: string; remote?: string } = {}
) {
	const commitSha = options.headSha ?? defaults.head;
	const treeSha = options.treeSha ?? defaults.tree;
	const original = { repo: options.remote ?? defaults.repo, branch: 'feature', sha: commitSha };
	const open = {
		headRefName: 'feature',
		headRefOid: commitSha,
		baseRefName: 'main' as const,
		state: 'OPEN' as 'OPEN' | 'MERGED' | 'CLOSED',
		isCrossRepository: false as const,
		isDraft: false,
		closingIssuesReferences: [],
		mergeCommit: null as null | { oid: string }
	};
	let merged = false;
	return {
		checkout: vi.fn(async () => original),
		defaultBranch: vi.fn(async () => 'main'),
		base: vi.fn(async () => defaults.base),
		tree: vi.fn(async () => treeSha),
		rebase: vi.fn(async () => commitSha),
		publish: vi.fn(async () => {}),
		check: vi.fn(async () => ({ mode: 'focused' as const, checkCount: 1, tree: treeSha })),
		factoryChanges: vi.fn(async () => false),
		checkFactories: vi.fn(async () => {}),
		pull: vi.fn(async () =>
			merged ? { ...open, state: 'MERGED' as const, mergeCommit: { oid: defaults.squash } } : open
		),
		merge: vi.fn(async () => {
			merged = true;
			return '';
		}),
		verifyMerged: vi.fn(async () => {})
	};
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
