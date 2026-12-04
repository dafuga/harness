import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { runLoopEvaluatorProcess } from '../../src/utils/execution-runtimes/runLoopEvaluatorProcess';

const mocks = vi.hoisted(() => {
	const lease = {
		env: { HARNESS_RESOURCE_LEASE: 'fake-lease', HARNESS_RESOURCE_CPUS: '2', UNRELATED: 'x' },
		track: vi.fn()
	};
	return {
		lease,
		run: vi.fn(),
		resourceWork: vi.fn((_request: unknown, work: (value: typeof lease) => unknown) => work(lease))
	};
});

vi.mock('../../src/utils/execution-runtimes/resourceWork', () => ({
	resourceWork: mocks.resourceWork
}));

vi.mock('../../src/adapters/execution-runtimes/BoundedCommandAdapter', () => ({
	BoundedCommandAdapter: class {
		run = mocks.run;
	}
}));

const result = { code: 0, stdout: Buffer.from('ok'), stderr: '' };

beforeEach(() => {
	vi.clearAllMocks();
	mocks.run.mockResolvedValue(result);
});

const evidence = (symbol: string, state: string) => ({
	unitId: 'function.execution-runtimes-run-loop-evaluator-process',
	symbol,
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

test('lease-request takes an agent-test lease and returns the command result', async () => {
	const output = await runLoopEvaluatorProcess('/fake/root', ['tool', 'a', 'b'], {});
	expect(output).toBe(result);
	expect(mocks.resourceWork).toHaveBeenCalledWith(
		{ priority: 'agent-test', label: 'Semantic evaluator' },
		expect.any(Function),
		process.env,
		{ signal: undefined }
	);
	const signal = new AbortController().signal;
	await runLoopEvaluatorProcess('/fake/root', ['tool'], { signal }, 'Project check');
	expect(mocks.resourceWork).toHaveBeenLastCalledWith(
		{ priority: 'agent-test', label: 'Project check' },
		expect.any(Function),
		process.env,
		{ signal }
	);
	recordExampleCases(evidence('runLoopEvaluatorProcess', 'lease-request'), [
		{
			name: 'default label is Semantic evaluator',
			input: { root: '/fake/root', argv: ['tool', 'a', 'b'] },
			output: { code: 0, stdout: 'ok', stderr: '' }
		},
		{
			name: 'explicit label is Project check and the abort signal reaches the lease wait',
			input: { root: '/fake/root', argv: ['tool'], label: 'Project check', signal: true },
			output: { code: 0, stdout: 'ok', stderr: '' }
		}
	]);
});

test('argv-cwd-options splits argv, forces cwd and passes options', async () => {
	await runLoopEvaluatorProcess('/fake/root', ['tool', 'a', 'b'], {
		cwd: '/ignored',
		input: 'in',
		timeoutMs: 5,
		maxBuffer: 10
	});
	expect(mocks.run).toHaveBeenCalledWith(
		'tool',
		['a', 'b'],
		expect.objectContaining({ cwd: '/fake/root', input: 'in', timeoutMs: 5, maxBuffer: 10 })
	);
	recordExampleCases(evidence('runLoopEvaluatorProcess', 'argv-cwd-options'), [
		{
			name: 'argv split and cwd forced to root',
			input: { root: '/fake/root', argv: ['tool', 'a', 'b'], cwd: '/ignored' },
			output: { command: 'tool', args: ['a', 'b'], cwd: '/fake/root' }
		}
	]);
});

test('env-merge forwards only resource variables plus requested env', async () => {
	await runLoopEvaluatorProcess('/fake/root', ['tool'], {
		env: { FOO: '1', HARNESS_RESOURCE_CPUS: '9' }
	});
	const env = mocks.run.mock.calls[0][2].env;
	expect(env).toStrictEqual({
		HARNESS_RESOURCE_LEASE: 'fake-lease',
		HARNESS_RESOURCE_CPUS: '9',
		FOO: '1'
	});
	recordExampleCases(evidence('runLoopEvaluatorProcess', 'env-merge'), [
		{
			name: 'UNRELATED dropped, requested env overrides lease CPUs',
			input: { env: { FOO: '1', HARNESS_RESOURCE_CPUS: '9' } },
			output: env
		}
	]);
});

test('tracks-child tracks the spawned child pid on the lease', async () => {
	const callerOnSpawn = vi.fn();
	await runLoopEvaluatorProcess('/fake/root', ['tool'], { onSpawn: callerOnSpawn });
	const onSpawn = mocks.run.mock.calls[0][2].onSpawn;
	onSpawn({ pid: 4321 });
	expect(mocks.lease.track).toHaveBeenCalledWith(4321);
	mocks.lease.track.mockClear();
	onSpawn({ pid: undefined });
	expect(mocks.lease.track).not.toHaveBeenCalled();
	expect(callerOnSpawn).not.toHaveBeenCalled();
	recordExampleCases(evidence('runLoopEvaluatorProcess', 'tracks-child'), [
		{
			name: 'spawned pid 4321 is tracked',
			input: { child: { pid: 4321 } },
			output: { tracked: [4321] }
		},
		{
			name: 'child without pid is not tracked',
			input: { child: { pid: undefined } },
			output: { tracked: [] }
		},
		{
			name: 'caller onSpawn is never invoked',
			input: { callerOnSpawn: true },
			output: { callerInvoked: false }
		}
	]);
});
