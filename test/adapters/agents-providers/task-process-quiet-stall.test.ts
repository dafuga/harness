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
