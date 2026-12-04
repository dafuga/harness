import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	isHeavyTestCommand,
	withMacHeavyTestLane
} from '../../src/utils/execution-runtimes/withMacHeavyTestLane';

test('Recognises full checks, Playwright and e2e Vitest runs', () => {
	const commands = [
		['bun', 'scripts/run-checks.ts'],
		['sh', '-c', 'bunx playwright test --project=web'],
		['bunx', 'vitest', 'run', 'test/a.e2e.test.ts'],
		['bun', 'run', 'test:e2e']
	];
	const outputs = commands.map(isHeavyTestCommand);
	expect(outputs).toEqual([true, true, true, true]);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-with-mac-heavy-test-lane',
			symbol: 'isHeavyTestCommand',
			state: 'recognises-full-checks-playwright-and-e2e-vitest-runs',
			evidence: 'examples-cases',
			file: 'recognises-full-checks-playwright-and-e2e-vitest-runs.json'
		},
		commands.map((args, index) => ({
			name: `heavy command ${index + 1}`,
			input: { args },
			output: isHeavyTestCommand(args)
		}))
	);
});

test('Leaves ordinary unit test commands out of the lane', () => {
	const commands = [['bunx', 'vitest', 'run', 'test/a.test.ts'], ['sh', '-c'], []];
	const outputs = commands.map(isHeavyTestCommand);
	expect(outputs).toEqual([false, false, false]);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-with-mac-heavy-test-lane',
			symbol: 'isHeavyTestCommand',
			state: 'leaves-ordinary-unit-test-commands-out-of-the-lane',
			evidence: 'examples-cases',
			file: 'leaves-ordinary-unit-test-commands-out-of-the-lane.json'
		},
		commands.map((args, index) => ({
			name: `ordinary command ${index + 1}`,
			input: { args },
			output: isHeavyTestCommand(args)
		}))
	);
});

test('Runs directly without a lock when the lane is disabled', async () => {
	const env = { A: '1' };
	const run = vi.fn(
		async (forwardedEnv: Record<string, string | undefined>, beforeStart: () => Promise<void>) => {
			await beforeStart();
			return 'ran';
		}
	);
	const result = await withMacHeavyTestLane(
		{ enabled: false, signal: new AbortController().signal, env },
		run
	);
	expect(result).toBe('ran');
	expect(run).toHaveBeenCalledTimes(1);
	expect(run).toHaveBeenCalledWith(env, expect.any(Function));
	const forwardedEnv = run.mock.calls[0]?.[0];
	expect(forwardedEnv).toEqual({ A: '1' });
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-with-mac-heavy-test-lane',
			symbol: 'isHeavyTestCommand',
			state: 'runs-directly-without-a-lock-when-the-lane-is-disabled',
			evidence: 'examples-cases',
			file: 'runs-directly-without-a-lock-when-the-lane-is-disabled.json'
		},
		[
			{
				name: 'disabled lane forwards the provided environment and runs',
				input: { enabled: false, env, beforeStartCalled: true },
				output: { result, runCalls: run.mock.calls.length, env: forwardedEnv }
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-with-mac-heavy-test-lane',
			symbol: 'withMacHeavyTestLane',
			state: 'runs-directly-without-a-lock-when-the-lane-is-disabled',
			evidence: 'examples-cases',
			file: 'runs-directly-without-a-lock-when-the-lane-is-disabled.json'
		},
		[
			{
				name: 'disabled lane returns workload result',
				input: { enabled: false, env },
				output: result
			}
		]
	);
});
