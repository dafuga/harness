import { contestedLanding } from '../../support/trackerLandingAuthority';
import { measureWorkload } from '../../support/measureWorkload';
import type { LandingRequest } from '../../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi, onTestFinished } from 'vitest';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	trackerLandingAuthority,
	trackerReplayFreezeAlerts
} from '../../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import {
	reconcileLanding,
	trackerLandPull
} from '../../../src/commands/projects-sessions/tracker-command/trackerLandPull';

const base = '1'.repeat(40),
	head = '2'.repeat(40),
	squash = '3'.repeat(40),
	tree = '4'.repeat(40),
	otherTree = '5'.repeat(40);
const target = { repo: 'fixture/project', id: 'fixture123', pr: 123 };
const { repo, id, pr } = target;
const signal = new AbortController().signal;

function queueFixture(node = 'hub') {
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
function gitFixture(options: { headSha?: string; treeSha?: string; remote?: string } = {}) {
	const commitSha = options.headSha ?? head;
	const treeSha = options.treeSha ?? tree;
	const original = { repo: options.remote ?? repo, branch: 'feature', sha: commitSha };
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
		base: vi.fn(async () => base),
		tree: vi.fn(async () => treeSha),
		rebase: vi.fn(async () => commitSha),
		publish: vi.fn(async () => {}),
		check: vi.fn(async () => ({ mode: 'focused' as const, checkCount: 1, tree: treeSha })),
		factoryChanges: vi.fn(async () => false),
		checkFactories: vi.fn(async () => {}),
		pull: vi.fn(async () =>
			merged ? { ...open, state: 'MERGED' as const, mergeCommit: { oid: squash } } : open
		),
		merge: vi.fn(async () => {
			merged = true;
			return '';
		}),
		verifyMerged: vi.fn(async () => {})
	};
}
test('the first ticket owns the repo across hosts and an uncertain merge never times out', () => {
	const { port, advance } = queueFixture();
	const a = { ...target, ticket: randomUUID() },
		b = { ...a, pr: 44, ticket: randomUUID() };
	expect(port({ ...a, action: 'wait' }, 'first').allowed).toBe(true);
	expect(port({ ...b, action: 'wait' }, 'second').allowed).toBe(false);
	expect(port({ ...a, action: 'authorize', base, head }, 'first').allowed).toBe(true);
	advance();
	expect(port({ ...b, action: 'wait' }, 'second').reason).toContain(id);
	expect(port({ ...a, action: 'release' }, 'second').allowed).toBe(false);
	expect(port({ ...a, action: 'inspect' }, 'first').pinned).toMatchObject({ base, head });
	expect(port({ ...a, action: 'release' }, 'first').allowed).toBe(true);
	expect(port({ ...b, action: 'wait' }, 'second').allowed).toBe(true);
});
test('a pinned replay excludes other landings across hosts until its owner thaws it', () =>
	measureWorkload('service.projects-sessions-tracker-hub-sync', 'release-replay-freeze', () => {
		const { port, advance } = queueFixture();
		const landing = { id, pr, repo, ticket: randomUUID() };
		const replay = { id, repo, ticket: randomUUID(), base };
		expect(port({ ...landing, action: 'wait' }, 'first').allowed).toBe(true);
		expect(port({ ...replay, action: 'freeze' }, 'second')).toMatchObject({
			allowed: true,
			freezeTicket: replay.ticket
		});
		expect(port({ ...replay, action: 'freeze', ticket: randomUUID() }, 'third')).toMatchObject({
			allowed: true,
			freezeTicket: replay.ticket
		});
		expect(
			port({ ...landing, repo: 'other/project', ticket: randomUUID(), action: 'wait' }, 'first')
				.allowed
		).toBe(true);
		expect(port({ ...replay, action: 'thaw', ticket: randomUUID() }, 'second').allowed).toBe(false);
		expect(port({ ...landing, action: 'renew' }, 'first').reason).toContain('frozen');
		expect(port({ ...landing, action: 'authorize', base, head }, 'first').allowed).toBe(false);
		expect(port({ ...replay, action: 'freeze', base: head }, 'third').allowed).toBe(false);
		advance();
		expect(port({ ...landing, action: 'wait' }, 'first').allowed).toBe(false);
		expect(port({ ...replay, id: 'another123', action: 'thaw' }, 'third').allowed).toBe(false);
		expect(port({ ...replay, action: 'thaw' }, 'third').allowed).toBe(true);
		expect(port({ ...landing, action: 'wait' }, 'first').allowed).toBe(true);
		expect(port({ ...landing, action: 'authorize', base, head }, 'first').allowed).toBe(true);
		expect(port({ ...replay, action: 'freeze' }, 'second').reason).toContain('in flight');
	}));
test('a replay freeze raises one stable alert at 75 minutes until thaw', () => {
	const { port, advance, clock, store } = queueFixture();
	const request = { id, repo, ticket: randomUUID(), base };
	port({ ...request, action: 'freeze' }, 'first');
	const alerts = trackerReplayFreezeAlerts(store, clock);
	advance(75 * 60_000 - 1);
	expect(alerts()).toEqual([]);
	advance(1);
	const first = alerts();
	expect(first).toMatchObject([{ item_id: id, kind: 'replay-freeze', at: clock() }]);
	advance();
	expect(trackerReplayFreezeAlerts(store, clock)()).toEqual(first);
	port({ ...request, action: 'thaw' }, 'second');
	expect(alerts()).toEqual([]);
});
test.each([2, 3])(
	'main moving at read %i refuses the merge and frees the slot',
	async (changedAt) => {
		const { port } = queueFixture();
		const git = gitFixture();
		let reads = 0;
		let interrupted = changedAt === 2;
		const queue = async (req: LandingRequest) => {
			if (req.action === 'wait' && interrupted) {
				interrupted = false;
				throw new Error('Tracker coordination is unavailable on this node');
			}
			return port(req, 'first');
		};
		git.base.mockImplementation(async () => (++reads >= changedAt ? squash : base));
		await expect(trackerLandPull({ id, pr }, queue, git, signal)).rejects.toThrow(/main moved/);
		expect(git.check).toHaveBeenCalledWith(id, head, base);
		expect(git.merge).not.toHaveBeenCalled();
		expect(port({ ...target, ticket: randomUUID(), action: 'wait' }, 'second').allowed).toBe(true);
	}
);
test('merge pins the checked head and reconciliation checks its squash parent and tree', async () => {
	const { port } = queueFixture();
	const git = gitFixture(),
		queue = async (req: LandingRequest) => port(req, 'first');
	git.verifyMerged.mockRejectedValueOnce(new Error('readback unavailable'));
	await expect(trackerLandPull({ id, pr }, queue, git, signal)).rejects.toThrow(
		'readback unavailable'
	);
	expect(git.merge).toHaveBeenCalledWith(repo, pr, head);
	expect(port({ ...target, ticket: randomUUID(), action: 'wait' }, 'second').allowed).toBe(false);
	expect(await reconcileLanding({ id, pr }, queue, git)).toContain('released');
	expect(git.verifyMerged).toHaveBeenCalledWith(squash, base, head, 'main');
});
test('tracker land reuses a passing shared-check receipt for the same tree and base from any enrolled host', async () => {
	const { port } = queueFixture();
	const candidate = { ticket: randomUUID(), id, pr, repo, base, head, tree };
	const receipt = { ...candidate, action: 'record-receipt', mode: 'focused', checkCount: 892 };
	const recorded = port(receipt, 'harbor-mbp-2');
	expect(recorded.allowed).toBe(true);
	const git = gitFixture({ headSha: '9'.repeat(40), treeSha: tree });
	const { store } = queueFixture('daniel-primary-mbp');
	const primaryQueue = await contestedLanding(store, port, { ...candidate, action: 'wait' });
	expect(await trackerLandPull({ id, pr }, primaryQueue, git, signal)).toContain('Merged');
	expect(git.check).not.toHaveBeenCalled();
	expect(git.merge).toHaveBeenCalledWith(repo, pr, '9'.repeat(40));
	const different = gitFixture({ headSha: '8'.repeat(40), treeSha: otherTree });
	expect(await trackerLandPull({ id, pr }, primaryQueue, different, signal)).toContain('Merged');
	expect(different.check).toHaveBeenCalledWith(id, '8'.repeat(40), base);
	const factory = gitFixture({ headSha: '9'.repeat(40), treeSha: tree });
	factory.factoryChanges.mockResolvedValue(true);
	expect(await trackerLandPull({ id, pr }, primaryQueue, factory, signal)).toContain('Merged');
	expect(factory.check).toHaveBeenCalledWith(id, '9'.repeat(40), base);
});
test('direct Harness landing blocks a changed factory when the exact gate fails', async () => {
	const { port } = queueFixture();
	const git = gitFixture({ remote: 'dafuga/harness' });
	const queue = async (req: LandingRequest) => port(req, 'first');
	git.factoryChanges.mockResolvedValue(true);
	git.checkFactories.mockRejectedValueOnce(new Error('TestFactory rejected factory'));
	const target = { id, pr, direct: true };
	await expect(trackerLandPull(target, queue, git, signal)).rejects.toThrow(
		'TestFactory rejected factory'
	);
	expect(git.checkFactories).toHaveBeenCalledWith(base, head);
	expect(git.merge).not.toHaveBeenCalled();
	expect(await trackerLandPull(target, queue, git, signal)).toContain('Merged');
	expect(git.check).not.toHaveBeenCalled();
	expect(git.merge).toHaveBeenCalledWith('dafuga/harness', pr, head);
});
test('slow check on one PR does not stall another ready PR in the landing queue and duplicate waits deduplicate', async () => {
	const { port } = queueFixture();
	let releaseSlow!: () => void;
	const slowCheckStarted = new Promise<void>((resolve) => {
		releaseSlow = resolve;
	});
	let finishSlowCheck!: () => void;
	const slowCheckGate = new Promise<void>((resolve) => {
		finishSlowCheck = resolve;
	});
	const slowGit = gitFixture();
	slowGit.check.mockImplementation(async () => {
		releaseSlow();
		await slowCheckGate;
		return { mode: 'focused' as const, checkCount: 1, tree };
	});
	const fastGit = gitFixture({ headSha: '7'.repeat(40), treeSha: otherTree });
	const slowLand = trackerLandPull(
		{ id, pr: 1104 },
		async (req) => port(req, 'daniel-primary-mbp'),
		slowGit,
		signal
	);
	await slowCheckStarted;
	try {
		expect(
			await trackerLandPull(
				{ id: 'fixture456', pr: 865 },
				async (req) => port(req, 'harbor-mbp-2'),
				fastGit,
				AbortSignal.timeout(1500)
			)
		).toContain('Merged');
		expect(fastGit.merge).toHaveBeenCalledWith(repo, 865, '7'.repeat(40));
	} finally {
		finishSlowCheck();
		await slowLand.catch(() => {});
	}
	await expect(slowLand).resolves.toContain('Merged');
	const firstTicket = { id, pr: 1158, repo, ticket: randomUUID() };
	const retryTicket = { id, pr: 1158, repo, ticket: randomUUID() };
	expect(port({ ...firstTicket, action: 'wait' }, 'dcnuc3').allowed).toBe(true);
	expect(port({ ...retryTicket, action: 'wait' }, 'dcnuc3').allowed).toBe(true);
	expect(port({ ...firstTicket, action: 'renew' }, 'dcnuc3').allowed).toBe(false);
});

test('a sustained landing queue wait names the current holder and alerts both items once', () => {
	const { store } = queueFixture();
	let now = 0;
	const port = trackerLandingAuthority(store, () => now);
	const first = { ...target, ticket: randomUUID(), action: 'wait' };
	const second = { ...first, ticket: randomUUID(), id: 'fixture456', pr: 44 };
	for (; now <= 620000; now += 10000) {
		expect(port(first, 'first').allowed).toBe(true);
		expect(port(second, 'second').allowed).toBe(false);
	}
	expect(
		store.database
			.prepare(
				"SELECT item_id FROM item_notes WHERE text LIKE '%landing queue wait%' ORDER BY item_id"
			)
			.all()
	).toEqual([{ item_id: id }, { item_id: 'fixture456' }]);
});
