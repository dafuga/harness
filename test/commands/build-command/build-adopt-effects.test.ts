import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { registerAdopt } from '../../../src/commands/development-tooling/build-command/buildAdoptCommand';
import { adoptEffects } from '../../../src/commands/development-tooling/build-command/buildAdoptEffects';
import type {
	BuildJudge,
	BuildPart
} from '../../../src/commands/development-tooling/build-command/buildTask.types';

let root: string;
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const files = ['Pill.svelte', 'pill.test.ts'];

/** A worker checkpoint: one commit on HEAD, kept only under the task queue's ref. */
function checkpoint(changed: Record<string, string>) {
	const head = git('rev-parse', 'HEAD');
	for (const [path, text] of Object.entries(changed)) writeFileSync(join(root, path), text);
	git('add', '--', ...Object.keys(changed));
	const commit = git('commit-tree', git('write-tree'), '-p', head, '-m', 'chore: preserve work');
	git('reset', '--hard', '-q', head);
	git('update-ref', 'refs/harness/tasks', commit);
	return commit;
}

beforeEach(async () => {
	root = await createTempDirectory('harness-build-adopt-');
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.invalid');
	writeFileSync(join(root, 'Pill.svelte'), 'scaffold\n');
	git('add', '.');
	git('commit', '-q', '-m', 'base');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the live effects of an adoption', () => {
	test('a commit is here only when the repository holds it', async () => {
		const effects = adoptEffects(root);
		expect(await effects.has(checkpoint({ 'Pill.svelte': 'candidate\n' }))).toBe(true);
		expect(await effects.has('d'.repeat(40))).toBe(false);
		expect(await effects.has('--help')).toBe(false);
	});

	test('the candidate files are written as the checkpoint has them, and nothing is staged', async () => {
		const kept = checkpoint({ 'Pill.svelte': 'candidate\n', 'pill.test.ts': 'a test\n' });
		const effects = adoptEffects(root);
		expect(await effects.changed(files)).toEqual([]);
		await effects.restore(kept, files);
		expect(read('Pill.svelte')).toBe('candidate\n');
		expect(read('pill.test.ts')).toBe('a test\n');
		expect(git('diff', '--cached', '--name-only')).toBe('');
		expect(await effects.changed(files)).toEqual(files);
	});

	test('putting the tree back restores a file HEAD has and removes one it lacks', async () => {
		const kept = checkpoint({ 'Pill.svelte': 'candidate\n', 'pill.test.ts': 'a test\n' });
		const effects = adoptEffects(root);
		await effects.restore(kept, files);
		await effects.restore('HEAD', files);
		expect(read('Pill.svelte')).toBe('scaffold\n');
		expect(existsSync(join(root, 'pill.test.ts'))).toBe(false);
		expect(git('status', '--porcelain')).toBe('');
	});
});

describe('the check and the report of an adoption', () => {
	test('the check runs in the tree and passes only when it exits 0', async () => {
		const effects = adoptEffects(root);
		const cwd = "require('node:fs').writeFileSync('ran.txt', process.cwd())";
		expect(await effects.check(['node', '-e', cwd], 20_000)).toBe(true);
		expect(existsSync(join(root, 'ran.txt'))).toBe(true);
		expect(await effects.check(['node', '-e', 'process.exit(1)'], 20_000)).toBe(false);
	});

	test('the check is given no more of the environment than a task check has', async () => {
		const env = {
			PATH: process.env.PATH,
			HOME: root,
			SECRET_TOKEN: 'x',
			HARNESS_BUILD_MOCK_EYE: '1'
		};
		const effects = adoptEffects(root, env);
		const leak = 'process.exit(process.env.SECRET_TOKEN ? 1 : 0)';
		expect(await effects.check(['node', '-e', leak], 20_000)).toBe(true);
		const mock = "process.exit(process.env.HARNESS_BUILD_MOCK_EYE === '1' ? 0 : 1)";
		expect(await effects.check(['node', '-e', mock], 20_000)).toBe(true);
	});
});

describe('how long the check of an adoption waits, and what it is given', () => {
	test('the check ends when its process exits, though something it started still runs', async () => {
		const effects = adoptEffects(root);
		const started = Date.now();
		expect(await effects.check(['sh', '-c', '(sleep 20 &) ; exit 1'], 30_000)).toBe(false);
		expect(await effects.check(['sh', '-c', '(sleep 20 &) ; exit 0'], 30_000)).toBe(true);
		expect(Date.now() - started).toBeLessThan(10_000);
	});

	test('a check that outlives its time limit is stopped and fails', async () => {
		const effects = adoptEffects(root);
		const started = Date.now();
		expect(await effects.check(['sleep', '20'], 500)).toBe(false);
		expect(Date.now() - started).toBeLessThan(10_000);
	});

	test('a check whose program is not there fails', async () => {
		const effects = adoptEffects(root);
		expect(await effects.check(['no-such-program-here'], 5_000)).toBe(false);
	});

	test('the check is given the user name: the eye reviewer signs in to its model with it', async () => {
		const env = { PATH: process.env.PATH, HOME: root, USER: 'dana', LOGNAME: 'dana' };
		const effects = adoptEffects(root, env);
		const named =
			"process.exit(process.env.USER === 'dana' && process.env.LOGNAME === 'dana' ? 0 : 1)";
		expect(await effects.check(['node', '-e', named], 20_000)).toBe(true);
	});

	test("the report is the tester's own file for the part, or nothing", async () => {
		const out = join(root, 'out');
		const judge: BuildJudge = { rows: 'rows.json', hash: 'h', out };
		const part = { component: 'Pill', image: 'shared-1.png' } as BuildPart;
		const effects = adoptEffects(root);
		expect(await effects.report(judge, part)).toBeUndefined();
		mkdirSync(out);
		writeFileSync(join(out, 'shared-1.json'), JSON.stringify({ part: 'Pill', verdict: 'pass' }));
		expect(await effects.report(judge, part)).toMatchObject({ verdict: 'pass' });
	});
});

describe('harness build adopt', () => {
	test('is registered with the part it adopts and the options of its check', () => {
		const build = new Command('build');
		registerAdopt(build);
		const adopt = build.commands.find((command) => command.name() === 'adopt')!;
		expect(adopt.usage()).toContain('<item>');
		const flags = adopt.options.map((option) => option.long);
		expect(flags).toEqual(expect.arrayContaining(['--part', '--checkpoint', '--eye-model']));
		expect(adopt.options.find((option) => option.long === '--part')!.mandatory).toBe(true);
	});
});
