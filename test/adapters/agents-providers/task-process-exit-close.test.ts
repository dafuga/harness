import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { ProviderSessionAdapter } from '../../../src/adapters/agents-providers/ProviderSessionAdapter';
import { collectTaskProcess } from '../../../src/adapters/agents-providers/module-task-runner-adapter/collectTaskProcess';
import type { TaskChild } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess.types';

function fakeChild(): TaskChild & { stdout: PassThrough } {
	const emitter = new EventEmitter();
	return Object.assign(emitter, {
		pid: undefined,
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough()
	}) as unknown as TaskChild & { stdout: PassThrough };
}

describe('collectTaskProcess exit-without-close guard and Gemini meter', () => {
	it('settles cleanly when child emits exit without close', async () => {
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('codex', undefined);
		const promise = collectTaskProcess(
			child,
			{
				provider: 'codex',
				model: 'gpt-6-luna',
				intelligence: 'medium',
				cwd: process.cwd(),
				prompt: 'test',
				signal: new AbortController().signal
			},
			meter,
			{ closeGraceMs: 25 }
		);
		child.stdout.write('{"type":"turn.completed"}\n');
		child.emit('exit', 0);
		const result = await promise;
		expect(result.code).toBe(0);
		expect(result.stdout).toContain('turn.completed');
	});

	it('settles cleanly on abort even if close never fires', async () => {
		const child = fakeChild();
		const controller = new AbortController();
		const meter = new ProviderSessionAdapter('claude', undefined);
		const promise = collectTaskProcess(
			child,
			{
				provider: 'claude',
				model: 'claude-haiku-5-5',
				intelligence: 'medium',
				cwd: process.cwd(),
				prompt: 'test',
				signal: controller.signal
			},
			meter,
			{ closeGraceMs: 25 }
		);
		controller.abort();
		const result = await promise;
		expect(result.stop).toBe('interrupted');
	});

	it('tracks Gemini peakContextTokens from init and step_update usage', () => {
		const meter = new ProviderSessionAdapter('gemini', undefined);
		meter.event(JSON.stringify({ event: 'init', conversation_id: 'abc' }));
		expect(meter.sample()).toEqual({ sessionId: 'abc', peakContextTokens: 0 });
		meter.event(
			JSON.stringify({ event: 'step_update', step_update: { usage: { input_tokens: 15229 } } })
		);
		expect(meter.sample().peakContextTokens).toBe(15229);
	});
});
it('retains a fast exit and output while a synchronous observer delays delivery', async () => {
	const child = fakeChild();
	let observed = 0;
	const result = collectTaskProcess(
		child,
		{
			provider: 'claude',
			model: 'claude-sonnet-5-5',
			intelligence: 'low',
			cwd: process.cwd(),
			prompt: 'test',
			signal: new AbortController().signal,
			onOutput: () => {
				Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
				observed++;
			}
		},
		new ProviderSessionAdapter('claude', undefined),
		{ closeGraceMs: 25 }
	);
	child.stdout.write('{"type":"result","result":"retained"}\n');
	child.emit('exit', 0);
	expect(await result).toMatchObject({
		code: 0,
		stdout: '{"type":"result","result":"retained"}\n'
	});
	expect(observed).toBe(1);
});
