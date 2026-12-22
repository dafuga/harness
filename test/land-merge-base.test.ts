import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { landMerge } from '../src/commands/development-tooling/factory-command/LandFactory/landFactoryActions';
import { repository } from './support/landRepository';

function squash(repo: ReturnType<typeof repository>, pr: number, base: string, head: string) {
	const headCommit = repo.tip(head);
	return {
		mode: base === 'main' ? 'land' : 'direct',
		pr,
		method: 'squash',
		sourceCommit: headCommit,
		headCommit,
		baseCommit: repo.tip(base),
		baseBranch: base,
		headBranch: head,
		worktree: repo.author
	};
}

test.each([
	[7, 'main', 'topic/main'],
	[9, 'hub-finish-batch', 'topic/batch']
])(
	'#%s: a squash only merges onto the base commit that was checked',
	async (pr, base, head) => {
		const repo = repository();
		const request = squash(repo, pr, base, head);
		const tip = repo.tip(base);
		const stale = { ...request, baseCommit: repo.tip(head) };
		expect(await landMerge(repo.author, stale)).toEqual({ status: 'moved', mergeCommit: null });
		expect(repo.tip(base)).toBe(tip);

		const merged = await landMerge(repo.author, request);
		expect(merged).toEqual({ status: 'merged', mergeCommit: repo.tip(base) });
		expect(repo.show(`${base} --no-patch --format=%P`)).toBe(tip);
	},
	60000
);

test('a pull request that was moved to another branch is not merged', async () => {
	const repo = repository();
	const request = squash(repo, 9, 'hub-finish-batch', 'topic/batch');
	const [main, batch] = [repo.tip('main'), repo.tip('hub-finish-batch')];
	const file = join(repo.root, 'pulls.json');
	const pulls = JSON.parse(readFileSync(file, 'utf8')) as Record<string, { base: string }>;
	pulls['9'].base = 'main';
	writeFileSync(file, JSON.stringify(pulls));
	const result = await landMerge(repo.author, request);
	expect(result).toEqual({ status: 'moved', mergeCommit: null });
	expect([repo.tip('main'), repo.tip('hub-finish-batch')]).toEqual([main, batch]);
}, 60000);
