import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { ModuleTaskRunnerAdapter } from '../../../src/adapters/agents-providers/ModuleTaskRunnerAdapter';
import { ProviderSessionAdapter } from '../../../src/adapters/agents-providers/ProviderSessionAdapter';
import { collectTaskProcess } from '../../../src/adapters/agents-providers/module-task-runner-adapter/collectTaskProcess';
import type { TaskChild } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess.types';
import { isInfraFailure } from '../../../src/commands/development-tooling/build-command/buildInfraRetry';
import {
	partLimit,
	workerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTaskPorts';

test('partLimit does not start counting until resource admission calls start() and pauses on re-queue', async () => {
	const limit = partLimit(80);
	try {
		await delay(100);
		expect(limit.signal.aborted).toBe(false);
		limit.start();
		await delay(25);
		limit.pause();
		await delay(100);
		expect(limit.signal.aborted).toBe(false);
		limit.start();
		await delay(80);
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

test('ModuleTaskRunnerAdapter invokes onWaiting then onAdmitted when the executor admits the run', async () => {
	const events: string[] = [];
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
		onWaiting: () => events.push('waiting'),
		onAdmitted: () => events.push('admitted')
	});
	expect(events).toEqual(['waiting', 'admitted']);
});

function failedTask(error: string) {
	return {
		status: 'failed' as const,
		task: {} as never,
		result: {
			provider: 'claude' as const,
			model: 'claude-haiku-5-5',
			intelligence: 'max' as const,
			reportedModel: null,
			text: '',
			worktree: '.',
			changedFiles: [],
			error,
			checkRounds: [],
			fallback: false,
			finishedAt: '',
			attempt: 'a1',
			sourceCommit: 'abc',
			executions: []
		}
	};
}

test('queued part reports waiting for resources (memory pressure) instead of a code failure', async () => {
	const notices: string[] = [];
	const limit = partLimit(60, (msg) => notices.push(msg), 20);
	try {
		await delay(40);
		expect(notices).toEqual(['waiting for resources (memory pressure)']);
		const result = workerOutcome(failedTask('Timed out waiting for resource reservation'), limit);
		expect(result.status).toBe('blocked');
		expect(result.error).toContain('waiting for resources (memory pressure)');
		expect(isInfraFailure(result.error)).toBe(true);
	} finally {
		limit.clear();
	}
});

test('pre-admission non-resource failures stay failed instead of reporting waiting for resources', () => {
	const limit = partLimit(60);
	try {
		const error = 'Task prompt exceeds the 96 KiB context admission limit.';
		const result = workerOutcome(failedTask(error), limit);
		expect(result.status).toBe('failed');
		expect(result.error).toBe(error);
		expect(isInfraFailure(result.error)).toBe(false);
	} finally {
		limit.clear();
	}
});

test('Claude object-shaped auth errors and authentication_failed api_error surface clearly', async () => {
	const runWith = (stdout: string) =>
		new ModuleTaskRunnerAdapter(async () => ({ code: 1, stdout })).run({
			provider: 'claude',
			model: 'claude-haiku-5-5',
			intelligence: 'max',
			cwd: '.',
			prompt: 'Goal',
			signal: new AbortController().signal
		});
	await expect(
		runWith(
			JSON.stringify({
				type: 'error',
				error: { type: 'authentication_failed', code: 'no_credential', message: 'No credentials' }
			})
		)
	).rejects.toThrow(/authentication failed \(no_credential\)/i);
	await expect(
		runWith(
			JSON.stringify({
				type: 'result',
				is_error: true,
				api_error: 'authentication_failed',
				result: 'Please run /login'
			})
		)
	).rejects.toThrow(/authentication failed \(authentication_failed\)/i);
});

test('collectTaskProcess fails fast when Claude emits authentication_failed without exiting', async () => {
	const emitter = new EventEmitter();
	const stdout = new PassThrough();
	const child = Object.assign(emitter, {
		stdout,
		stderr: new PassThrough(),
		stdin: new PassThrough(),
		exitCode: null,
		signalCode: null,
		kill: () => {
			void Promise.resolve().then(() => {
				emitter.emit('exit', 1);
				emitter.emit('close', 1);
			});
			return true;
		}
	}) as unknown as TaskChild;
	const meter = new ProviderSessionAdapter('claude', undefined);
	const settled = collectTaskProcess(
		child,
		{
			provider: 'claude',
			model: 'claude-haiku-5-5',
			intelligence: 'max',
			cwd: '.',
			prompt: 'Goal',
			signal: new AbortController().signal
		},
		meter,
		{ resultGraceMs: 25, closeGraceMs: 25 }
	);
	stdout.write(
		JSON.stringify({
			type: 'assistant',
			error: 'authentication_failed',
			api_error: 'no_credential'
		}) + '\n'
	);
	const outcome = await Promise.race([
		settled,
		delay(300).then(() => {
			throw new Error('collectTaskProcess hung instead of failing fast on authentication_failed');
		})
	]);
	expect(outcome.code).toBe(1);
});
