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

const runInput = () => ({
	provider: 'claude' as const,
	model: 'claude-haiku-5-5',
	intelligence: 'max' as const,
	cwd: '.',
	prompt: 'Goal',
	signal: new AbortController().signal
});

test('partLimit counts only admitted time: not the first wait, nor a later round held in the queue', async () => {
	const limit = partLimit(80);
	try {
		await delay(100);
		expect(limit.signal.aborted).toBe(false);
		limit.start();
		await delay(25);
		// Round 2 of PrivateBrowserViewerPage's Browser toolbar sat 8.6 min in the queue (#1248).
		limit.waiting('Waiting for CPU and memory reservations');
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
	await expect(runner.run(runInput())).rejects.toThrow(/authentication failed \(no_credential\)/i);
});

test('ModuleTaskRunnerAdapter invokes onAdmitted and forwards onWaiting to the executor', async () => {
	let admittedCount = 0;
	const waited: string[] = [];
	const runner = new ModuleTaskRunnerAdapter(async (_command, input, admitted) => {
		input.onWaiting?.('CPU reserve is exhausted');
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
		...runInput(),
		onWaiting: (reason) => waited.push(reason),
		onAdmitted: () => {
			admittedCount += 1;
		}
	});
	expect(admittedCount).toBe(1);
	expect(waited).toEqual(['CPU reserve is exhausted']);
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

test('queued part reports the real resource wait reason instead of hardcoded memory pressure', async () => {
	const notices: string[] = [];
	const limit = partLimit(60, (msg) => notices.push(msg), 20);
	try {
		await delay(40);
		expect(notices).toEqual(['waiting for resources']);
		limit.waiting('CPU reserve is exhausted');
		limit.waiting('CPU reserve is exhausted');
		limit.waiting('Waiting for CPU and memory reservations');
		expect(notices).toEqual([
			'waiting for resources',
			'waiting for resources (CPU reserve is exhausted)',
			'waiting for resources (Waiting for CPU and memory reservations)'
		]);
		const result = workerOutcome(
			failedTask(
				'Resource queue wait timed out; last reason: Waiting for CPU and memory reservations'
			),
			limit
		);
		expect(result.status).toBe('blocked');
		expect(result.error).toContain(
			'waiting for resources (Waiting for CPU and memory reservations)'
		);
		expect(result.error).not.toContain('memory pressure');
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
		new ModuleTaskRunnerAdapter(async () => ({ code: 1, stdout })).run(runInput());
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
	const settled = collectTaskProcess(child, runInput(), meter, {
		resultGraceMs: 25,
		closeGraceMs: 25
	});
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
