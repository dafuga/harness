import type { CheckedReceipt } from '../../../src/commands/projects-sessions/tracker-command/trackerLandPull.types';
import type { LandingRequest } from '../../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi, onTestFinished } from 'vitest';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerLandingAuthority } from '../../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import {
	reconcileLanding,
	trackerLandPull
} from '../../../src/commands/projects-sessions/tracker-command/trackerLandPull';

const base = '1'.repeat(40),
	head = '2'.repeat(40),
	squash = '3'.repeat(40),
	tree = '4'.repeat(40),
	otherTree = '5'.repeat(40);
const repo = 'fixture/project',
	id = 'fixture123',
	pr = 123;
const signal = new AbortController().signal;

function queueFixture() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, 'hub');
	store.appendLocal({ itemId: id, fields: { title: 'First fixture PR', status: 'open' } });
	store.appendLocal({
		itemId: 'fixture456',
		fields: { title: 'Second fixture PR', status: 'open' }
	});
	let now = 1000;
	return {
		port: trackerLandingAuthority(store, () => now),
		advance: () => {
			now += 130000;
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
		check: vi.fn(
			async (): Promise<CheckedReceipt> => ({
				mode: 'focused',
				checkCount: 1,
				tree: treeSha
			})
		),
		factoryChanges: vi.fn(async (): Promise<string[]> => []),
		checkFactories: vi.fn(async (): Promise<string[]> => []),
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
	const a = { id, pr, repo, ticket: randomUUID() },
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
		expect(port({ id, pr, repo, ticket: randomUUID(), action: 'wait' }, 'second').allowed).toBe(
			true
		);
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
	expect(port({ id, pr, repo, ticket: randomUUID(), action: 'wait' }, 'second').allowed).toBe(
		false
	);
	expect(await reconcileLanding({ id, pr }, queue, git)).toContain('released');
	expect(git.verifyMerged).toHaveBeenCalledWith(squash, base, head, 'main');
});
test('tracker land reuses a passing shared-check receipt for the same tree and base from any enrolled host', async () => {
	const { port } = queueFixture();
	const recorded = port(
		{
			action: 'record-receipt',
			ticket: randomUUID(),
			id,
			pr,
			repo,
			base,
			head,
			tree,
			mode: 'focused',
			checkCount: 892
		},
		'harbor-mbp-2'
	);
	expect(recorded.allowed).toBe(true);
	const git = gitFixture({ headSha: '9'.repeat(40), treeSha: tree });
	const primaryQueue = async (req: LandingRequest) => port(req, 'daniel-primary-mbp');
	expect(await trackerLandPull({ id, pr }, primaryQueue, git, signal)).toContain('Merged');
	expect(git.check).not.toHaveBeenCalled();
	expect(git.merge).toHaveBeenCalledWith(repo, pr, '9'.repeat(40));
	const different = gitFixture({ headSha: '8'.repeat(40), treeSha: otherTree });
	expect(await trackerLandPull({ id, pr }, primaryQueue, different, signal)).toContain('Merged');
	expect(different.check).toHaveBeenCalledWith(id, '8'.repeat(40), base);
	const factory = gitFixture({ headSha: '9'.repeat(40), treeSha: tree });
	factory.factoryChanges.mockResolvedValue(['DesignFactory']);
	factory.check.mockResolvedValue({
		mode: 'focused',
		checkCount: 1,
		tree,
		factoryChecks: ['test-factory:DesignFactory:mock']
	});
	expect(await trackerLandPull({ id, pr }, primaryQueue, factory, signal)).toContain('Merged');
	expect(factory.check).toHaveBeenCalledWith(id, '9'.repeat(40), base);
});
test.each(['queued', 'direct'] as const)(
	'%s Harness landing requires a receipt for each changed factory before taking a slot',
	async (lane) => {
		const { port } = queueFixture();
		const git = gitFixture({ remote: 'dafuga/harness' });
		const queue = vi.fn(async (req: LandingRequest) => port(req, 'first'));
		const attachFactoryReceipt = vi.fn(async () => {});
		git.factoryChanges.mockResolvedValue(['DesignFactory', 'TestFactory']);
		const target = { id, pr, direct: lane === 'direct', attachFactoryReceipt };
		const setChecks = (factoryChecks: string[]) => {
			git.check.mockResolvedValue({ mode: 'focused', checkCount: 3, tree, factoryChecks });
			git.checkFactories.mockResolvedValue(factoryChecks);
		};
		for (const checks of [
			[],
			['test-factory:DesignFactory:live', 'test-factory:UnrelatedFactory:mock'],
			['test-factory:DesignFactory:mock', 'test-factory:TestFactory:live']
		]) {
			setChecks(checks);
			await expect(trackerLandPull(target, queue, git, signal)).rejects.toThrow(
				/Passing TestFactory receipt required for .*TestFactory/
			);
			expect(queue.mock.calls.some(([request]) => request.action === 'wait')).toBe(false);
			expect(attachFactoryReceipt).not.toHaveBeenCalled();
			expect(git.merge).not.toHaveBeenCalled();
		}

		setChecks(['test-factory:DesignFactory:mock', 'test-factory:TestFactory:mock']);
		await expect(trackerLandPull(target, queue, git, signal)).resolves.toContain('Merged');
		expect(attachFactoryReceipt).toHaveBeenCalledWith({
			base,
			head,
			tree,
			checks: ['test-factory:DesignFactory:mock', 'test-factory:TestFactory:mock']
		});
		expect(git.merge).toHaveBeenCalledWith('dafuga/harness', pr, head);
		if (target.direct) expect(git.check).not.toHaveBeenCalled();
		else expect(git.checkFactories).not.toHaveBeenCalled();
	}
);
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
