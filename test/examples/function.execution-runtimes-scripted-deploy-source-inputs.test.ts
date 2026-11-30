import { afterEach, beforeEach, test, vi } from 'vitest';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ZodError } from 'zod';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { runProcess } from '../../src/core/execution-runtimes/scripted-deploy/runProcess';
import { prepareDeployInputs } from '../../src/core/execution-runtimes/scripted-deploy/sourceInputs';

vi.mock('../../src/core/execution-runtimes/scripted-deploy/runProcess', () => ({
	runProcess: vi.fn()
}));

const unitId = 'function.execution-runtimes-scripted-deploy-source-inputs';
const symbol = 'prepareDeployInputs';
const evidence = 'examples-cases';
const REV = 'a'.repeat(40);
const TIP = 'c'.repeat(40);
const repository = 'https://example.test/dep.git';
const dep = { checkout: '/fake/dep', repository, sourceRef: 'refs/heads/main', revision: REV };
const runProcessMock = vi.mocked(runProcess);
const tempDirs: string[] = [];

function freshWork(): string {
	const dir = mkdtempSync(join(tmpdir(), 'deploy-inputs-'));
	tempDirs.push(dir);
	return dir;
}

/** Answers `ls-remote` with the given line, every other git call with empty output. */
function useRemote(line: string, failing?: { command: string; error: Error }): void {
	runProcessMock.mockImplementation(async (_file, args) => {
		if (failing?.command === args[0] && failing) throw failing.error;
		return args[0] === 'ls-remote' ? line : '';
	});
}

async function rejection(promise: Promise<unknown>): Promise<Error> {
	try {
		await promise;
	} catch (error) {
		return error as Error;
	}
	throw new Error('Expected the promise to reject.');
}

/** Replaces the per-run temp directory so recorded commands stay deterministic. */
function portableCalls(work: string) {
	return runProcessMock.mock.calls.map(([file, args, options]) => ({
		file,
		args: args.map((arg) => arg.split(work).join('<work>')),
		options
	}));
}

beforeEach(() => {
	runProcessMock.mockReset();
});

afterEach(() => {
	for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('prepareDeployInputs creates only the deps directory when there are no inputs', async () => {
	useRemote(`${TIP}\trefs/heads/main\n`);
	const work = freshWork();
	const result = await prepareDeployInputs({} as never, work);
	expect(result).toBe(join(work, 'deps'));
	expect(statSync(result).isDirectory()).toBe(true);
	expect(runProcessMock).not.toHaveBeenCalled();
	recordExampleCases({ unitId, symbol, state: 'no-inputs', evidence, file: 'no-inputs.json' }, [
		{
			name: 'config without inputs creates only the deps directory',
			input: { config: {}, revision: REV },
			output: { directory: 'deps', runProcessCalls: 0 }
		}
	]);
});

test('prepareDeployInputs verifies the source and makes a shallow bare copy', async () => {
	useRemote(`${TIP}\trefs/heads/main\n`);
	const work = freshWork();
	const target = join(work, 'deps', 'lib.git');
	const config = { inputs: { lib: dep } };
	await prepareDeployInputs(config as never, work);
	const verify = { cwd: '/fake/dep', description: 'Release source verification' };
	const copy = { description: 'Pinned build input lib' };
	expect(runProcessMock.mock.calls).toEqual([
		['git', ['ls-remote', '--exit-code', repository, 'refs/heads/main'], verify],
		['git', ['merge-base', '--is-ancestor', REV, TIP], verify],
		['git', ['init', '--quiet', '--bare', target], copy],
		[
			'git',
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
			copy
		],
		['git', ['-C', target, 'symbolic-ref', 'HEAD', 'refs/heads/deploy-input'], copy]
	]);
	recordExampleCases(
		{ unitId, symbol, state: 'shallow-copy', evidence, file: 'shallow-copy.json' },
		[
			{
				name: 'pinned input is verified then fetched as a depth-one bare copy',
				input: config,
				output: { commands: portableCalls(work) }
			}
		]
	);
});

test('prepareDeployInputs rejects a remote branch other than the source ref', async () => {
	useRemote(`${TIP}\trefs/heads/other\n`);
	const work = freshWork();
	const run = prepareDeployInputs({ inputs: { lib: dep } } as never, work);
	await expect(run).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message: 'Unexpected release source branch.'
	});
	expect(runProcessMock).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{ unitId, symbol, state: 'wrong-branch', evidence, file: 'wrong-branch.json' },
		[
			{
				name: 'ls-remote returns refs/heads/other for refs/heads/main',
				input: { sourceRef: 'refs/heads/main', remote: `${TIP}\trefs/heads/other` },
				error: 'Unexpected release source branch.'
			}
		]
	);
});

test('prepareDeployInputs rejects malformed remote and pinned revisions', async () => {
	useRemote('nothex\trefs/heads/main');
	const remoteError = await rejection(
		prepareDeployInputs({ inputs: { lib: dep } } as never, freshWork())
	);
	expect(remoteError).toBeInstanceOf(ZodError);

	runProcessMock.mockReset();
	useRemote(`${TIP}\trefs/heads/main\n`);
	const pinError = await rejection(
		prepareDeployInputs({ inputs: { lib: { ...dep, revision: 'HEAD' } } } as never, freshWork())
	);
	expect(pinError).toBeInstanceOf(ZodError);
	expect(runProcessMock.mock.calls.map(([, args]) => args[0])).toEqual(['ls-remote']);
	recordExampleCases({ unitId, symbol, state: 'bad-shas', evidence, file: 'bad-shas.json' }, [
		{
			name: 'malformed ls-remote commit is rejected',
			input: { remote: 'nothex\trefs/heads/main' },
			error: remoteError.message
		},
		{
			name: 'non-hex pinned revision is rejected before any merge-base or init',
			input: { revision: 'HEAD', commandsRun: ['ls-remote'] },
			error: pinError.message
		}
	]);
});

test('prepareDeployInputs stops before copying an unreachable revision', async () => {
	const work = freshWork();
	const failure = new Error('Release source verification failed (exit 1).');
	useRemote(`${TIP}\trefs/heads/main\n`, { command: 'merge-base', error: failure });
	await expect(prepareDeployInputs({ inputs: { lib: dep } } as never, work)).rejects.toBe(failure);
	expect(runProcessMock.mock.calls.some(([, args]) => args[0] === 'init')).toBe(false);
	recordExampleCases({ unitId, symbol, state: 'unreachable', evidence, file: 'unreachable.json' }, [
		{
			name: 'merge-base rejection stops before git init',
			input: { revision: REV, remote: `${TIP}\trefs/heads/main` },
			error: failure.message
		}
	]);
});
