import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { loadNonMainBranchMap } from '../../src/lib/explorer/explorerGitBatch';

let root = '';
const git = (...args: string[]) =>
	execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
		cwd: root,
		encoding: 'utf8'
	}).trim();
const commit = (message: string) => {
	git('commit', '-q', '--allow-empty', '-m', message);
	return git('rev-parse', 'HEAD');
};
const branch = (name: string, from: string) => git('checkout', '-q', '-b', name, from);
const shas: string[] = [];

/** What one `git branch --contains` per commit answered. */
const contains = (sha: string, skipMain: boolean) =>
	git('branch', '--format=%(refname:short)', '--contains', sha)
		.split('\n')
		.find((name) => name && !name.startsWith('(') && !(skipMain && name === 'main'));
const expected = (skipMain: boolean) =>
	new Map(
		shas.flatMap((sha) => (contains(sha, skipMain) ? [[sha, contains(sha, skipMain)!]] : []))
	);

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'branch-map-'));
	git('init', '-q', '-b', 'main');
	const base = commit('base');
	git('update-ref', 'refs/remotes/origin/main', base);
	shas.push(commit('local main ahead of the remote'));
	branch('topic', base);
	const shared = commit('shared');
	shas.push(shared);
	branch('zeta', shared);
	shas.push(commit('only on zeta'));
	branch('alpha', shared);
	shas.push(commit('only on alpha'));
	branch('merged', base);
	shas.push(commit('before the merge'));
	git('merge', '-q', '--no-ff', '-m', 'merge zeta', 'zeta');
	shas.push(git('rev-parse', 'HEAD'));
	git('checkout', '-q', '--detach', base);
	shas.push(commit('on no branch'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

it('names the same branch as one call per commit, with few and with many branches', () => {
	const map = () => loadNonMainBranchMap(root, 'origin/main', shas);
	expect(map()).toEqual(expected(true));
	expect(map().size).toBe(shas.length - 2);
	for (let i = 0; i < 30; i++) git('branch', `extra-${String(i).padStart(2, '0')}`, 'origin/main');
	expect(map()).toEqual(expected(false));
	expect(map().get(shas[0]!)).toBe('main');
}, 30_000);
