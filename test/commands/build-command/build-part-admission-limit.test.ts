import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { ModuleTaskRunnerAdapter } from '../../../src/adapters/agents-providers/ModuleTaskRunnerAdapter';
import { partLimit } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';

test('partLimit does not start counting until resource admission calls start()', async () => {
	const limit = partLimit(60);
	try {
		await delay(100);
		expect(limit.signal.aborted).toBe(false);
		limit.start();
		await delay(100);
		expect(limit.signal.aborted).toBe(true);
		expect(limit.signal.reason).toBeInstanceOf(DOMException);
		expect((limit.signal.reason as DOMException).name).toBe('TimeoutError');
	} finally {
		limit.clear();
	}
});

test('Claude authentication_failed / no_credential surfaces a clear auth failure', async () => {
	const runner = new ModuleTaskRunnerAdapter(async () => ({
		code: 1,
		stdout: [
			JSON.stringify({
				type: 'assistant',
				error: 'authentication_failed',
				api_error: 'no_credential'
			}),
			JSON.stringify({
				type: 'result',
				is_error: true,
				api_error: 'no_credential',
				result: 'Not logged in · Please run /login'
			})
		].join('\n')
	}));
	await expect(
		runner.run({
			provider: 'claude',
			model: 'claude-haiku-5-5',
			intelligence: 'max',
			cwd: '.',
			prompt: 'Goal',
			signal: new AbortController().signal
		})
	).rejects.toThrow(/authentication failed \(no_credential\)/i);
});

test('ModuleTaskRunnerAdapter invokes onAdmitted when the executor admits the run', async () => {
	let admittedCount = 0;
	const runner = new ModuleTaskRunnerAdapter(async (_command, input, admitted) => {
		admitted?.(input);
		return {
			code: 0,
			stdout: [
				JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' }),
				JSON.stringify({ type: 'result', is_error: false, result: 'OK' })
			].join('\n')
		};
	});
	await runner.run({
		provider: 'claude',
		model: 'claude-haiku-5-5',
		intelligence: 'max',
		cwd: '.',
		prompt: 'Goal',
		signal: new AbortController().signal,
		onAdmitted: () => {
			admittedCount += 1;
		}
	});
	expect(admittedCount).toBe(1);
});
