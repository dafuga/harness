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
import { afterEach, vi } from 'vitest';
import { runLandFactory } from '../../src/commands/development-tooling/factory-command/LandFactory/landFactoryRun';
import type { LandFactoryRequest } from '../../src/commands/development-tooling/factory-command/LandFactory/landFactoryRun.types';
import { engine, gh } from './landPrograms';

const created: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	while (created.length) rmSync(created.pop()!, { recursive: true, force: true });
});

export const git = (cwd: string, ...args: string[]) =>
	execFileSync('/usr/bin/git', ['-C', cwd, ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();

const files = {
	'src/cli/index.ts': engine,
	'src/list.ts': 'export const list = 1;\n',
	'test/list.test.ts': "import { list } from '../src/list';\nlist;\n",
	'test/other.test.ts': '',
	'package.json': '{ "type": "module", "scripts": { "typecheck": "! cat types.txt" } }\n',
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
	vi.stubEnv('HARNESS_UNIT_PEER_HOME', join(root, 'unit-home'));
}

/** Main and a batch branch, each with one open pull request, and main has moved since. */
export function repository() {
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
