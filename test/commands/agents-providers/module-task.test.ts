import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { buildProgram } from '../../../src/cli/program';
import { measureWorkload } from '../../support/measureWorkload';
import {
	parseWorkerConcurrency,
	runWorkerPool,
	shouldIdleWait,
	workerSlotId
} from '../../../src/commands/agents-providers/module-task-command/runWorkerPool';
test('module task commands retain the existing evidence-based task check', () =>
	measureWorkload('command.agents-providers-module-task', 'module-task-command-discovery', () => {
		const task = buildProgram().commands.find((c) => c.name() === 'task')!;
		expect(
			task.commands.map((c) => c.name()),
			'module task commands must be discoverable'
		).toEqual(
			expect.arrayContaining([
				'check',
				'feature',
				'add',
				'show',
				'list',
				'prompt',
				'worker',
				'retry',
				'review',
				'sync'
			])
		);
		expect(task.commands.find((c) => c.name() === 'add')!.options.map((o) => o.long)).toEqual(
			expect.arrayContaining(['--input', '--model', '--intelligence', '--assignee'])
		);
		expect(task.commands.find((c) => c.name() === 'worker')!.options.map((o) => o.long)).toEqual(
			expect.arrayContaining(['--concurrency', '--prune-worktree'])
		);
	}));

test('worker pool validates concurrency, fans out slots, and drains active work without idle sleep', async () => {
	expect(parseWorkerConcurrency(undefined)).toBe(1);
	expect(parseWorkerConcurrency('12')).toBe(12);
	expect(() => parseWorkerConcurrency('0')).toThrow('between 1 and 64');
	expect(() => parseWorkerConcurrency('65')).toThrow('between 1 and 64');
	expect(() => parseWorkerConcurrency('abc')).toThrow('between 1 and 64');
	expect(workerSlotId('nuc', 1, 1)).toBe('nuc');
	expect(workerSlotId('nuc', 2, 4)).toBe('nuc-2');
	expect(shouldIdleWait('idle')).toBe(true);
	expect(shouldIdleWait('blocked')).toBe(true);
	expect(shouldIdleWait('review')).toBe(false);
	expect(shouldIdleWait('failed')).toBe(false);

	const controller = new AbortController();
	const seen: string[] = [];
	const queue = ['review', 'review', 'idle', 'idle'];
	const started = performance.now();
	await runWorkerPool({
		worker: 'nuc',
		watch: true,
		concurrency: 2,
		idleWaitMs: 5000,
		signal: controller.signal,
		runOnce: async (workerId) => {
			seen.push(workerId);
			const status = queue.shift() ?? 'idle';
			if (status === 'idle') controller.abort();
			return { status };
		},
		onResult: () => {}
	});
	expect(performance.now() - started).toBeLessThan(1000);
	expect(seen).toEqual(expect.arrayContaining(['nuc-1', 'nuc-2']));
	expect(seen.length).toBeGreaterThanOrEqual(3);
});
