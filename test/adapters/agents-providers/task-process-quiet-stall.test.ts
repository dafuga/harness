import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderSessionAdapter } from '../../../src/adapters/agents-providers/ProviderSessionAdapter';
import { collectTaskProcess } from '../../../src/adapters/agents-providers/module-task-runner-adapter/collectTaskProcess';
import type { TaskChild } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess.types';

function fakeChild(): TaskChild & { stdout: PassThrough } {
	return Object.assign(new EventEmitter(), {
		pid: undefined,
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough()
	}) as unknown as TaskChild & { stdout: PassThrough };
}

const task = (provider: 'claude' | 'codex') => ({
	provider,
	model: 'claude-haiku-5-5',
	intelligence: 'medium' as const,
	cwd: process.cwd(),
	prompt: 'test',
	signal: new AbortController().signal
});
const options = { closeGraceMs: 25, resultGraceMs: 50 };

/**
 * Build runs 106+ on dcnuc3: 40 worker turns of Haiku ended at 15-41 minutes with no cost and no
 * result ('Task CLI timed out.' at the monitor's 15 min, '17 min part limit'). A worker that
 * prints nothing for the quiet limit is stalled, and ends then instead of holding the part.
 */
describe('a worker that goes quiet', () => {
	afterEach(() => void delete process.env.HARNESS_TASK_QUIET_MS);

	it('stops as stalled once no output line arrives for the quiet limit', async () => {
		process.env.HARNESS_TASK_QUIET_MS = '150';
		// A real process, so the stop can end it: it prints its init line, then hangs silent.
		const script = 'console.log(\'{"type":"system","subtype":"init"}\');setInterval(()=>{},1000)';
		const child = spawn(process.execPath, ['-e', script], { stdio: 'pipe', detached: true });
		const meter = new ProviderSessionAdapter('claude', undefined);
		const promise = collectTaskProcess(child, task('claude'), meter, options);
		const result = await promise;
		expect(result.stop).toBe('stalled');
	});

	it('keeps running while lines keep arriving', async () => {
		process.env.HARNESS_TASK_QUIET_MS = '300';
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('claude', undefined);
		const promise = collectTaskProcess(child, task('claude'), meter, options);
		for (let i = 0; i < 4; i++) {
			child.stdout.write('{"type":"assistant"}\n');
			await new Promise((resolve) => setTimeout(resolve, 150));
		}
		child.stdout.write('{"type":"result","is_error":false,"result":"Done"}\n');
		child.emit('exit', 0);
		expect((await promise).stop).toBeUndefined();
	});

	it('leaves other providers to their own limits', async () => {
		process.env.HARNESS_TASK_QUIET_MS = '100';
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('codex', undefined);
		const promise = collectTaskProcess(child, task('codex'), meter, options);
		await new Promise((resolve) => setTimeout(resolve, 300));
		child.stdout.write('{"type":"turn.completed"}\n');
		child.emit('exit', 0);
		expect((await promise).stop).toBeUndefined();
	});
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * #1444: a review stopped at its limit 32,300 tokens into a thought, and #1363's stream that
 * stood still 650 tokens in, gave the same words. The time of the CLI's last line is what tells
 * a call that was still printing from one that had gone quiet long before it was stopped.
 */
describe('a call stopped from outside', () => {
	const count = '{"type":"system","subtype":"thinking_tokens","estimated_tokens":250}\n';
	/** Four counts of thought 40 ms apart, then nothing for `quiet` ms, then the stop. */
	async function stoppedAfter(quiet: number) {
		const stop = new AbortController();
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('claude', undefined);
		const input = { ...task('claude'), signal: stop.signal };
		const promise = collectTaskProcess(child, input, meter, options);
		for (let i = 0; i < 4; i++) {
			child.stdout.write(count);
			await pause(40);
		}
		await pause(quiet);
		stop.abort();
		return promise;
	}

	it('says how long its CLI had printed nothing by then', async () => {
		const stalled = await stoppedAfter(400);
		expect(stalled.stop).toBe('interrupted');
		expect(stalled.quietMs).toBeGreaterThanOrEqual(400);
		const printing = await stoppedAfter(0);
		expect(printing.stop).toBe('interrupted');
		expect(printing.quietMs).toBeLessThan(350);
	});

	it('a call that ended by itself was not stopped: it gives no such time', async () => {
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('claude', undefined);
		const promise = collectTaskProcess(child, task('claude'), meter, options);
		child.stdout.write('{"type":"result","is_error":false,"result":"Done"}\n');
		child.emit('exit', 0);
		expect((await promise).quietMs).toBeUndefined();
	});
});
