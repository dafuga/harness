import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';
import type { CheckedReceipt } from '../../src/commands/projects-sessions/tracker-command/trackerLandPull.types';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerLandingAuthority } from '../../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';

const base = '1'.repeat(40),
	head = '2'.repeat(40),
	squash = '3'.repeat(40),
	tree = '4'.repeat(40),
	otherTree = '5'.repeat(40);
const repo = 'fixture/project',
	id = 'fixture123',
	pr = 123;

export function queueFixture() {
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
export function gitFixture(options: { headSha?: string; treeSha?: string; remote?: string } = {}) {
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

export { base, head, squash, tree, otherTree, repo, id, pr };
