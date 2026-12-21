import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { git, repository } from '../../support/landRepository';

const unit = 'vitest:test/list.test.ts';

test('land: a worse unit stays out, and a clean one is rebased, checked and merged', async () => {
	const repo = repository();
	const main = repo.tip('main');
	writeFileSync(join(repo.root, 'fail'), '');
	const request = { mode: 'land' as const, pr: '7', item: 'demo7' };
	const blocked = await repo.land(request);
	expect(blocked).toMatchObject({ status: 'blocked', mergeCommit: null });
	expect(repo.tip('main')).toBe(main);
	expect(repo.notes()).toContain('expected 2');
	expect(repo.notes()).toContain('#7');

	rmSync(join(repo.root, 'fail'));
	const merged = await repo.land(request);
	expect(merged).toMatchObject({ status: 'merged', mergeCommit: repo.tip('main'), attempts: 1 });
	const run = repo.runs().at(-1)!;
	expect(run).toEqual({ head: repo.tip('topic/main'), against: main, units: [unit] });
	expect(repo.show('main:src/list.ts')).toContain('list = 2');
	expect(repo.show('main:docs/main.md')).toBe('main moved');
	expect(git(repo.author, 'worktree', 'list').split('\n')).toHaveLength(1);
}, 60000);

test('land: a branch that already merged main keeps its merge and lands', async () => {
	const repo = repository();
	const { author } = repo;
	const save = (path: string, text: string, message: string) => {
		writeFileSync(join(author, path), text);
		git(author, 'add', '.');
		git(author, 'commit', '-qm', message);
	};
	const push = (branch: string) => git(author, 'push', '-q', 'origin', 'HEAD:refs/heads/' + branch);
	// The first part of the topic landed squashed, so replaying its commits conflicts with main.
	git(author, 'checkout', '-q', '--detach', repo.tip('topic/main'));
	save('src/list.ts', 'export const list = 4;\n', 'feat: change the list again');
	const topic = git(author, 'rev-parse', 'HEAD');
	git(author, 'checkout', '-q', '--detach', repo.tip('main'));
	save('src/list.ts', 'export const list = 4;\n', 'feat: land the first part');
	const first = git(author, 'rev-parse', 'HEAD');
	save('docs/later.md', 'main moved again\n', 'docs: move main again');
	push('main');
	git(author, 'checkout', '-q', '--detach', topic);
	git(author, 'merge', '-q', '--no-edit', first);
	save('src/list.ts', 'export const list = 5;\n', 'feat: finish the list');
	push('topic/main');
	const [main, head] = [repo.tip('main'), repo.tip('topic/main')];

	const merged = await repo.land({ mode: 'land', pr: '7', item: 'demo7' });
	expect(merged).toMatchObject({ status: 'merged', mergeCommit: repo.tip('main') });
	expect(repo.runs().at(-1)).toMatchObject({ head: repo.tip('topic/main'), against: main });
	expect(repo.show('topic/main --no-patch --format=%P').split(' ')).toEqual([head, main]);
	expect(repo.show('main:src/list.ts')).toContain('list = 5');
	expect(repo.show('main:docs/later.md')).toBe('main moved again');
}, 60000);

test('land: skipped tests need a name and a reason, and both reach the note', async () => {
	const repo = repository();
	const main = repo.tip('main');
	const request = { mode: 'land' as const, pr: '7', item: 'demo7', skipTests: true, by: 'Lead' };
	expect(await repo.land(request)).toMatchObject({ status: 'refused' });
	expect(repo.tip('main')).toBe(main);
	const merged = await repo.land({ ...request, skipReason: 'The engine is down' });
	expect(merged.status).toBe('merged');
	expect(repo.runs()).toEqual([]);
	expect(repo.notes()).toContain('Tests skipped by Lead: The engine is down');
}, 60000);

test('direct then sweep: the batch gets the change, and main gets it with a merge commit', async () => {
	const repo = repository();
	const batch = repo.tip('hub-finish-batch');
	const direct = await repo.land({ mode: 'direct', pr: '9', item: 'demo9' });
	expect(direct).toMatchObject({ status: 'merged', mergeCommit: repo.tip('hub-finish-batch') });
	expect(repo.runs().at(-1)).toMatchObject({ against: batch, units: [unit] });

	const main = repo.tip('main');
	const early = await repo.land({ mode: 'sweep' });
	expect(early).toMatchObject({ status: 'refused' });
	expect(repo.tip('main')).toBe(main);

	git(repo.author, 'fetch', '-q', 'origin');
	git(repo.author, 'checkout', '-q', '--detach', 'origin/hub-finish-batch');
	git(repo.author, 'merge', '-q', '--no-edit', 'origin/main');
	git(repo.author, 'push', '-q', 'origin', 'HEAD:refs/heads/hub-finish-batch');
	const swept = await repo.land({ mode: 'sweep', item: 'demo9' });
	expect(swept).toMatchObject({ status: 'merged', mergeCommit: repo.tip('main') });
	const parents = repo.show('main --no-patch --format=%P').split(' ');
	expect(parents).toEqual([main, repo.tip('hub-finish-batch')]);
	expect(repo.show('main:src/list.ts')).toContain('list = 3');
	const run = repo.runs().at(-1)!;
	expect(run.against).toBe(main);
	expect(run.units).toContain(unit);
}, 90000);

test('direct: type errors the batch already has are reported, and new ones block', async () => {
	const repo = repository();
	const { author } = repo;
	const old = "src/old.ts(71,3): error TS2741: Property 'title' is missing.\n";
	const save = (branch: string, text: string) => {
		writeFileSync(join(author, 'types.txt'), text);
		git(author, 'add', '.');
		git(author, 'commit', '-qm', 'chore: change what the type check prints');
		git(author, 'push', '-qf', 'origin', 'HEAD:refs/heads/' + branch);
	};
	const start = (branch: string) => {
		git(author, 'fetch', '-q', 'origin');
		git(author, 'checkout', '-q', '--detach', 'origin/' + branch);
	};
	start('hub-finish-batch');
	save('hub-finish-batch', old);
	const batch = repo.tip('hub-finish-batch');
	start('topic/batch');
	git(author, 'rebase', '-q', 'origin/hub-finish-batch');
	save('topic/batch', old.replace('71,3', '80,3') + 'src/list.ts(1,1): error TS2322: New.\n');
	const request = { mode: 'direct' as const, pr: '9', item: 'demo9' };
	expect(await repo.land(request)).toMatchObject({ status: 'blocked' });
	expect(repo.tip('hub-finish-batch')).toBe(batch);
	expect(repo.notes()).toContain('src/list.ts: error TS2322: New.');
	expect(repo.notes()).not.toContain('TS2741');

	save('topic/batch', old.replace('71,3', '80,3'));
	expect(await repo.land(request)).toMatchObject({ status: 'merged' });
	expect(repo.tip('hub-finish-batch')).not.toBe(batch);
}, 90000);
