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
		commandResult: { code: 0, stdout: Buffer.from('ok'), stderr: '' },
		run: vi.fn(),
		resourceWork: vi.fn()
	};
});

vi.mock('../../src/utils/execution-runtimes/resourceWork', () => ({
	resourceWork: mocks.resourceWork
}));

vi.mock('../../src/adapters/execution-runtimes/BoundedCommandAdapter', () => ({
	BoundedCommandAdapter: class BoundedCommandAdapter {
		run = mocks.run;
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
	mocks.resourceWork.mockImplementation((_request: unknown, action: (lease: unknown) => unknown) =>
		action(mocks.lease)
	);
	mocks.run.mockResolvedValue(mocks.commandResult);
});

/** Summarizes the command result so the recorded output stays plain JSON. */
function summary(result: { code: number; stdout: Buffer; stderr: string }) {
	return { code: result.code, stdout: result.stdout.toString(), stderr: result.stderr };
}

test('lease-request takes an agent-test lease with the given label', async () => {
	const result = await runLoopEvaluatorProcess('/fake/root', ['tool', 'a', 'b'], {});
	expect(result).toBe(mocks.commandResult);
	expect(mocks.resourceWork).toHaveBeenLastCalledWith(
		{ priority: 'agent-test', label: 'Semantic evaluator' },
		expect.any(Function)
	);
	const labelled = await runLoopEvaluatorProcess(
		'/fake/root',
		['tool', 'a', 'b'],
		{},
		'Project check'
	);
	expect(labelled).toBe(mocks.commandResult);
	expect(mocks.resourceWork).toHaveBeenLastCalledWith(
		{ priority: 'agent-test', label: 'Project check' },
		expect.any(Function)
	);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-run-loop-evaluator-process',
			symbol: 'runLoopEvaluatorProcess',
			state: 'lease-request',
			evidence: 'examples-cases',
			file: 'lease-request.json'
		},
		[
			{
				name: 'default label leases an agent-test slot',
				input: { root: '/fake/root', argv: ['tool', 'a', 'b'] },
				output: {
					request: { priority: 'agent-test', label: 'Semantic evaluator' },
					result: summary(result)
				}
			},
			{
				name: 'explicit label is passed to the lease',
				input: { root: '/fake/root', argv: ['tool', 'a', 'b'], label: 'Project check' },
				output: {
					request: { priority: 'agent-test', label: 'Project check' },
					result: summary(labelled)
				}
			}
		]
	);
});

test('argv-cwd-options splits argv, forces cwd and passes options', async () => {
	const result = await runLoopEvaluatorProcess('/fake/root', ['tool', 'a', 'b'], {
		cwd: '/ignored',
		input: 'in',
		timeoutMs: 5,
		maxBuffer: 10
	});
	expect(result).toBe(mocks.commandResult);
	expect(mocks.run).toHaveBeenCalledWith(
		'tool',
		['a', 'b'],
		expect.objectContaining({ cwd: '/fake/root', input: 'in', timeoutMs: 5, maxBuffer: 10 })
	);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-run-loop-evaluator-process',
			symbol: 'runLoopEvaluatorProcess',
			state: 'argv-cwd-options',
			evidence: 'examples-cases',
			file: 'argv-cwd-options.json'
		},
		[
			{
				name: 'argv splits into command and arguments with cwd forced to root',
				input: {
					root: '/fake/root',
					argv: ['tool', 'a', 'b'],
					options: { cwd: '/ignored', input: 'in', timeoutMs: 5, maxBuffer: 10 }
				},
				output: {
					command: 'tool',
					args: ['a', 'b'],
					cwd: '/fake/root',
					input: 'in',
					timeoutMs: 5,
					maxBuffer: 10,
					result: summary(result)
				}
			}
		]
	);
});

test('env-merge forwards only resource variables from the lease plus requested env', async () => {
	await runLoopEvaluatorProcess('/fake/root', ['tool', 'a', 'b'], {
		env: { FOO: '1', HARNESS_RESOURCE_CPUS: '9' }
	});
	const forwarded = mocks.run.mock.calls[0][2].env;
	expect(forwarded).toStrictEqual({
		HARNESS_RESOURCE_LEASE: 'fake-lease',
		HARNESS_RESOURCE_CPUS: '9',
		FOO: '1'
	});
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-run-loop-evaluator-process',
			symbol: 'runLoopEvaluatorProcess',
			state: 'env-merge',
			evidence: 'examples-cases',
			file: 'env-merge.json'
		},
		[
			{
				name: 'requested CPU override wins and unrelated lease variables are dropped',
				input: {
					leaseEnv: mocks.lease.env,
					requestedEnv: { FOO: '1', HARNESS_RESOURCE_CPUS: '9' }
				},
				output: { env: forwarded }
			}
		]
	);
});

test('tracks-child tracks the spawned child pid on the lease', async () => {
	const callerOnSpawn = vi.fn();
	await runLoopEvaluatorProcess('/fake/root', ['tool', 'a', 'b'], { onSpawn: callerOnSpawn });
	const onSpawn = mocks.run.mock.calls[0][2].onSpawn as (child: { pid?: number }) => void;
	onSpawn({ pid: 4321 });
	expect(mocks.lease.track).toHaveBeenCalledWith(4321);
	mocks.lease.track.mockClear();
	onSpawn({ pid: undefined });
	expect(mocks.lease.track).not.toHaveBeenCalled();
	expect(callerOnSpawn).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-run-loop-evaluator-process',
			symbol: 'runLoopEvaluatorProcess',
			state: 'tracks-child',
			evidence: 'examples-cases',
			file: 'tracks-child.json'
		},
		[
			{
				name: 'spawned pid is tracked on the lease',
				input: { child: { pid: 4321 } },
				output: { tracked: [4321] }
			},
			{
				name: 'child without a pid is not tracked',
				input: { child: { pid: undefined } },
				output: { tracked: [] }
			},
			{
				name: 'caller-supplied onSpawn is never invoked',
				input: { callerOnSpawn: 'provided' },
				output: { callerInvoked: false }
			}
		]
	);
});
