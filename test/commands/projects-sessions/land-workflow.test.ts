import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { runLandFactory } from '../../../src/commands/development-tooling/factory-command/landFactoryRun';
import type { LandFactoryRequest } from '../../../src/commands/development-tooling/factory-command/landFactoryRun.types';
import { engine, gh } from '../../support/landPrograms';

const created: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	while (created.length) rmSync(created.pop()!, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
	execFileSync('/usr/bin/git', ['-C', cwd, ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();

const files = {
	'src/cli/index.ts': engine,
	'src/list.ts': 'export const list = 1;\n',
	'test/list.test.ts': "import { list } from '../src/list';\nlist;\n",
	'test/other.test.ts': '',
	'package.json': '{ "type": "module", "scripts": { "typecheck": "true" } }\n',
	'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json':
		'{"contracts":{},"pages":{}}',
	'specification/units/.keep': '',
	'.gitignore': 'node_modules\n.cache\n'
};

/** Fake GitHub and tracker programs; git is real apart from the address of its remote. */
function installPrograms(root: string, bin: string) {
	const pulls = {
		7: { branch: 'topic/main', base: 'main', files: ['src/list.ts'] },
		9: { branch: 'topic/batch', base: 'hub-finish-batch', files: ['src/list.ts'] }
	};
	writeFileSync(join(root, 'pulls.json'), JSON.stringify(pulls));
	const remote =
		'if test "$1 $2" = "remote get-url"; then echo https://github.com/fixture/harness;';
	const shims = {
		git: `#!/bin/sh\n${remote} else exec /usr/bin/git "$@"; fi\n`,
		gh,
		tracker: '#!/bin/sh\nprintf "%s\\n" "$@" >> "$FIXTURE_ROOT/notes"\n'
	};
	for (const [name, text] of Object.entries(shims))
		writeFileSync(join(bin, name), text, { mode: 0o700 });
	vi.stubEnv('PATH', `${bin}:${process.env.PATH ?? ''}`);
	vi.stubEnv('FIXTURE_ROOT', root);
}

/** Main and a batch branch, each with one open pull request, and main has moved since. */
function repository() {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-land-flow-')));
	created.push(root);
	const [bare, author, bin] = ['origin.git', 'author', 'bin'].map((name) => join(root, name));
	mkdirSync(bin);
	git(root, 'init', '-q', '--bare', '--initial-branch=main', bare);
	git(root, 'clone', '-q', bare, author);
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(author, path)), { recursive: true });
		writeFileSync(join(author, path), text);
	};
	const commit = (branch: string, message: string) => {
		git(author, 'add', '.');
		git(author, 'commit', '-qm', message);
		git(author, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
		return git(author, 'rev-parse', 'HEAD');
	};
	for (const name of ['author', 'publisher']) {
		if (name === 'publisher') git(root, 'clone', '-q', bare, join(root, name));
		git(join(root, name), 'config', 'user.name', 'Fixture');
		git(join(root, name), 'config', 'user.email', 'fixture@example.invalid');
		git(join(root, name), 'config', 'commit.gpgsign', 'false');
	}
	for (const [path, text] of Object.entries(files)) write(path, text);
	const start = commit('main', 'chore: start');
	write('src/list.ts', 'export const list = 2;\n');
	commit('topic/main', 'feat: change the list');
	git(author, 'checkout', '-q', '--detach', start);
	write('docs/batch.md', 'batch\n');
	commit('hub-finish-batch', 'docs: open the batch');
	write('src/list.ts', 'export const list = 3;\n');
	commit('topic/batch', 'feat: change the list in the batch');
	git(author, 'checkout', '-q', '--detach', start);
	write('docs/main.md', 'main moved\n');
	commit('main', 'docs: move main');
	installPrograms(root, bin);
	const read = (name: string) =>
		existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : '';
	return {
		root,
		author,
		tip: (branch: string) => git(bare, 'rev-parse', 'refs/heads/' + branch),
		show: (what: string) => git(bare, 'show', ...what.split(' ')),
		runs: () =>
			read('runs.jsonl')
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line) as { head: string; against: string; units: string[] }),
		notes: () => read('notes'),
		land: (request: LandFactoryRequest) => runLandFactory({ ...request, root: author })
	};
}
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
