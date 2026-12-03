import { statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { prepareDeployInputs } from '../../src/core/execution-runtimes/scripted-deploy/sourceInputs';
import { runProcess } from '../../src/core/execution-runtimes/scripted-deploy/runProcess';
import type { Cases } from './function.execution-runtimes-scripted-deploy-source-inputs.test.types';

vi.mock('../../src/core/execution-runtimes/scripted-deploy/runProcess');

const REV = 'a'.repeat(40);
const TIP = 'c'.repeat(40);
const dep = {
	checkout: '/fake/dep',
	repository: 'https://example.test/dep.git',
	sourceRef: 'refs/heads/main',
	revision: REV
};
const run = vi.mocked(runProcess);

beforeEach(() => {
	run.mockReset();
});

function answerLsRemote(lsRemote: string) {
	run.mockImplementation(async (_file, args) => (args[0] === 'ls-remote' ? lsRemote : ''));
}

function argsOfCalls(): string[][] {
	return run.mock.calls.map(([, args]) => args);
}

function record(state: string, cases: Cases) {
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-source-inputs',
			symbol: 'prepareDeployInputs',
			state,
			evidence: 'examples-cases',
			file: state + '.json'
		},
		cases
	);
}

test('no-inputs', async () => {
	await withTempDir('deploy-inputs-none-', async (work) => {
		const input = await prepareDeployInputs({} as never, work);
		expect(input).toBe(join(work, 'deps'));
		expect(statSync(input).isDirectory()).toBe(true);
		expect(run).not.toHaveBeenCalled();
		record('no-inputs', [
			{ name: 'config without inputs creates only deps', input: {}, output: 'deps' }
		]);
	});
});

test('shallow-copy', async () => {
	await withTempDir('deploy-inputs-copy-', async (work) => {
		answerLsRemote(`${TIP}\trefs/heads/main\n`);
		await prepareDeployInputs({ inputs: { lib: dep } } as never, work);
		const target = join(work, 'deps', 'lib.git');
		expect(argsOfCalls()).toEqual([
			['ls-remote', '--exit-code', 'https://example.test/dep.git', 'refs/heads/main'],
			['merge-base', '--is-ancestor', REV, TIP],
			['init', '--quiet', '--bare', target],
			[
				'-C',
				target,
				'fetch',
				'--quiet',
				'--no-tags',
				'--depth=1',
				pathToFileURL('/fake/dep').href,
				REV + ':refs/heads/deploy-input'
			],
			['-C', target, 'symbolic-ref', 'HEAD', 'refs/heads/deploy-input']
		]);
		expect(run.mock.calls.every(([file]) => file === 'git')).toBe(true);
		const options = run.mock.calls.map(([, , opts]) => opts);
		expect(options.slice(0, 2)).toStrictEqual([
			{ cwd: '/fake/dep', description: 'Release source verification' },
			{ cwd: '/fake/dep', description: 'Release source verification' }
		]);
		expect(options.slice(2)).toStrictEqual([
			{ description: 'Pinned build input lib' },
			{ description: 'Pinned build input lib' },
			{ description: 'Pinned build input lib' }
		]);
		record('shallow-copy', [
			{ name: 'verified shallow bare copy runs five git calls', input: { lib: dep }, output: 5 }
		]);
	});
});

test('wrong-branch', async () => {
	await withTempDir('deploy-inputs-branch-', async (work) => {
		answerLsRemote(`${TIP}\trefs/heads/other\n`);
		await expect(
			prepareDeployInputs({ inputs: { lib: dep } } as never, work)
		).rejects.toMatchObject({
			name: 'ExpectedCliError',
			message: 'Unexpected release source branch.'
		});
		expect(run).toHaveBeenCalledTimes(1);
		record('wrong-branch', [
			{
				name: 'ls-remote ref other than sourceRef is rejected',
				input: { lib: dep },
				error: 'Unexpected release source branch.'
			}
		]);
	});
});

test('bad-shas', async () => {
	await withTempDir('deploy-inputs-sha-', async (work) => {
		answerLsRemote('nothex\trefs/heads/main');
		await expect(
			prepareDeployInputs({ inputs: { lib: dep } } as never, work)
		).rejects.toMatchObject({ name: 'ZodError' });
		run.mockReset();
		answerLsRemote(`${TIP}\trefs/heads/main\n`);
		const bad = { inputs: { lib: { ...dep, revision: 'HEAD' } } };
		await withTempDir('deploy-inputs-rev-', async (fresh) => {
			await expect(prepareDeployInputs(bad as never, fresh)).rejects.toMatchObject({
				name: 'ZodError'
			});
		});
		expect(argsOfCalls().map((args) => args[0])).toEqual(['ls-remote']);
		record('bad-shas', [
			{ name: 'malformed remote sha is rejected', input: 'nothex', error: 'ZodError' },
			{ name: 'non-hex pinned revision is rejected', input: 'HEAD', error: 'ZodError' }
		]);
	});
});

test('unreachable', async () => {
	await withTempDir('deploy-inputs-unreachable-', async (work) => {
		const err = new Error('merge-base failed');
		run.mockImplementation(async (_file, args) => {
			if (args[0] === 'merge-base') throw err;
			return args[0] === 'ls-remote' ? `${TIP}\trefs/heads/main\n` : '';
		});
		await expect(prepareDeployInputs({ inputs: { lib: dep } } as never, work)).rejects.toBe(err);
		expect(argsOfCalls().some((args) => args[0] === 'init')).toBe(false);
		record('unreachable', [
			{ name: 'unreachable revision stops before init', input: REV, error: 'merge-base failed' }
		]);
	});
});
