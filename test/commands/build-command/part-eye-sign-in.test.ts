import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { adoptEffects } from '../../../src/commands/development-tooling/build-command/buildAdoptEffects';
import { checkEnvironment } from '../../../src/commands/development-tooling/build-command/buildCheckEnvironment';
import { judgeExistingFile } from '../../../src/commands/development-tooling/build-command/buildExistingJudge';
import { runEyeRejudge } from '../../../src/commands/development-tooling/build-command/eyeRejudgeCommand';
import { eyeReviewerFrom } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeMock';
import { reviewerSignIn } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeSignIn';
import type {
	BuildPart,
	TaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { failed, tierOne, tooStrict } from './partEyeFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

/** The account this process runs as: what a Mac's Claude CLI finds its saved sign-in by. */
const account = userInfo().username;
const signedIn = { USER: account, LOGNAME: account };
/** The session a tracker launcher starts: it names no user. */
const nameless = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
const kept = { USER: process.env.USER, LOGNAME: process.env.LOGNAME };

/** The model runner starts the reviewer's Claude CLI from this process: what it would pass on. */
function seenByRunner() {
	const seen: Record<string, string | undefined>[] = [];
	runner.call.mockImplementation(async () => {
		seen.push({ USER: process.env.USER, LOGNAME: process.env.LOGNAME });
		return { model: 'claude-sonnet-5-5', costUsd: 0.01, data: tooStrict };
	});
	return seen;
}

beforeEach(() => {
	delete process.env.USER;
	delete process.env.LOGNAME;
});
afterEach(() => {
	Object.assign(process.env, kept);
	runner.call.mockReset();
});

describe('the sign-in a reviewer process is given', () => {
	test('a session that names no user: the account the process runs as', () => {
		expect(reviewerSignIn({})).toEqual(signedIn);
		expect(reviewerSignIn({}, () => 'dana')).toEqual({ USER: 'dana', LOGNAME: 'dana' });
	});

	test('a session that names its user keeps it', () => {
		const dana = () => 'dana';
		expect(reviewerSignIn({ USER: 'kim' }, dana)).toEqual({ USER: 'kim', LOGNAME: 'kim' });
		expect(reviewerSignIn({ LOGNAME: 'lee' }, dana)).toEqual({ USER: 'lee', LOGNAME: 'lee' });
		expect(reviewerSignIn({ USER: 'kim', LOGNAME: 'lee' })).toEqual({
			USER: 'kim',
			LOGNAME: 'lee'
		});
	});

	test('under Bun, which runs every part check and calls a nameless user "unknown": still the system\'s name', () => {
		const module = join(
			process.cwd(),
			'src/commands/development-tooling/build-command/part-tester/partEyeSignIn.ts'
		);
		const asks = `const { reviewerSignIn } = await import(${JSON.stringify(module)}); console.log(JSON.stringify(reviewerSignIn({})));`;
		const said = execFileSync('bun', ['-e', asks], { env: nameless, encoding: 'utf8' });
		expect(JSON.parse(said)).toEqual(signedIn);
	});

	test('no account to name: nothing is made up', () => {
		expect(reviewerSignIn({}, () => undefined)).toEqual({});
	});

	test('a check is given the sign-in and nothing else it was not given before', () => {
		const secret = {
			ANTHROPIC_API_KEY: 'k',
			GH_TOKEN: 't',
			SSH_AUTH_SOCK: '/s',
			SHELL: '/bin/zsh'
		};
		const session = { ...nameless, TMPDIR: '/tmp', ...secret, HARNESS_BUILD_MOCK_EYE: 'real' };
		const given = checkEnvironment(session);
		expect(Object.keys(given).sort()).toEqual(
			['HARNESS_BUILD_MOCK_EYE', 'HOME', 'LOGNAME', 'PATH', 'TMPDIR', 'USER'].sort()
		);
		expect(given).toMatchObject({ ...signedIn, HARNESS_BUILD_MOCK_EYE: 'real' });
		expect(Object.keys(checkEnvironment({ PATH: '/bin' })).sort()).toEqual([
			'LOGNAME',
			'PATH',
			'USER'
		]);
	});
});

describe('every path that runs the eye review signs its reviewer in', () => {
	const pair = { design: syntheticPng(42, 21), built: syntheticPng(40, 20), rows: [] };

	test('the task check: the reviewer it names is started with the user name', async () => {
		const seen = seenByRunner();
		// partTesterCheck makes its reviewer so, from the environment of its own process.
		await eyeReviewerFrom({ model: 'sonnet' }, nameless, process.cwd()).review(pair);
		expect(seen).toEqual([signedIn]);
	});

	test('harness build eye-review: the reviewer is started with the user name', () =>
		withTempDir('eye-sign-in-', async (root) => {
			const seen = seenByRunner();
			const bundle = join(root, 'rx2/shared-5');
			mkdirSync(bundle, { recursive: true });
			writeFileSync(join(bundle, 'design.png'), syntheticPng(42, 21));
			writeFileSync(join(bundle, 'built.png'), syntheticPng(40, 20));
			const report = tierOne([failed('picture', 'shared-5.png')]);
			writeFileSync(join(bundle, 'verdict.json'), JSON.stringify(report));
			await runEyeRejudge([bundle], { model: 'sonnet' }, { env: nameless, cwd: root });
			expect(seen).toEqual([signedIn]);
		}));

	test('harness build adopt: its check is given the user name', () =>
		withTempDir('eye-sign-in-', async (root) => {
			const named = `process.exit(process.env.USER === '${account}' && process.env.LOGNAME === '${account}' ? 0 : 1)`;
			const effects = adoptEffects(root, { ...nameless, HOME: root });
			expect(await effects.check(['node', '-e', named], 20_000)).toBe(true);
		}));

	test('the existing-component judge: its check is given the user name', () =>
		withTempDir('eye-sign-in-', async (root) => {
			// A stand-in for the check's program: it says who it was started as, and judges nothing.
			mkdirSync(join(root, 'bin'));
			const said = '#!/bin/sh\nprintf \'%s %s\' "$USER" "$LOGNAME" > "$HOME/started-as"\n';
			writeFileSync(join(root, 'bin/bun'), said);
			chmodSync(join(root, 'bin/bun'), 0o755);
			const part = {
				...{ name: 'Pill', component: 'Pill', kind: 'component', existing: true },
				...{ target: 'Pill.svelte', test: 'pill.test.ts', uses: [], image: 'shared-1.png' }
			} as unknown as BuildPart;
			const judge = { rows: 'rows.json', hash: 'h', out: join(root, 'out') };
			const build = { judge, parts: [part], eyeModel: 'claude-sonnet-5-5:high' } as TaskBuild;
			const env = { PATH: `${join(root, 'bin')}:${process.env.PATH}`, HOME: root, TMPDIR: root };
			const verdict = await judgeExistingFile(root, build, part, env);
			expect(verdict).toEqual({ passed: false, detail: 'the shared tester left no verdict' });
			expect(readFileSync(join(root, 'started-as'), 'utf8')).toBe(`${account} ${account}`);
		}));
});
