import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import { ModuleTaskRunnerAdapter } from '../../../src/adapters/agents-providers/ModuleTaskRunnerAdapter';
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

/**
 * Stands in for `claude -p`; no model is called. It leaves one command in a session of its own,
 * as Claude starts every Bash command, and one in its group, then stays open the way a session
 * with a running background command does. `exits` ends by itself right after its result.
 */
const workerStub = `
const { spawn } = require('node:child_process');
const mode = process.argv.at(-1);
const sleeping = (detached) => spawn('sleep', ['300'], { detached, stdio: 'ignore' }).pid;
const left = mode === 'exits' ? [] : [sleeping(true), sleeping(false)];
const print = (event) => console.log(JSON.stringify(event));
print({ type: 'system', subtype: 'init', model: 'claude-haiku-5-5', left });
if (mode !== 'silent') print({ type: 'result', is_error: false, result: 'Done', total_cost_usd: 0.02 });
if (mode === 'exits') process.exit(3);
setInterval(() => {}, 1000);
`;
const leftNames = ['own-session command', 'group command'];
const quick = { closeGraceMs: 25, resultGraceMs: 50 };
const patient = { closeGraceMs: 25, resultGraceMs: 2_000 };
const task = (provider: 'claude' | 'codex', signal = new AbortController().signal) => ({
	provider,
	model: provider === 'claude' ? 'claude-haiku-5-5' : 'gpt-6-luna',
	intelligence: 'medium' as const,
	cwd: process.cwd(),
	prompt: 'test',
	signal
});

function startWorker(mode: 'open' | 'silent' | 'exits') {
	const child = spawn(process.execPath, ['-e', workerStub, mode], {
		stdio: 'pipe',
		detached: true
	});
	const left = new Promise<number[]>((resolve) => {
		child.stdout.once('data', (chunk: Buffer) =>
			resolve(JSON.parse(String(chunk).split('\n')[0]).left)
		);
		child.once('close', () => resolve([]));
	});
	return { child, left };
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const running = (left: number[]) => leftNames.filter((_, index) => alive(left[index]));

/** Task-owned teardown on every outcome: the stub's group and both commands it left. */
async function stopWorker({ child, left }: ReturnType<typeof startWorker>) {
	for (const pid of [-child.pid!, ...(await left)]) {
		try {
			process.kill(pid, 'SIGKILL');
		} catch {
			/* It already stopped. */
		}
	}
}

describe('collectTaskProcess exit-without-close guard and Gemini meter', () => {
	it('settles cleanly when child emits exit without close', async () => {
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('codex', undefined);
		const promise = collectTaskProcess(child, task('codex'), meter, { closeGraceMs: 25 });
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
		const promise = collectTaskProcess(child, task('claude', controller.signal), meter, {
			closeGraceMs: 25
		});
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

describe('collectTaskProcess session end', () => {
	it('ends a Claude session whose result is in, with the commands it left running', async () => {
		const worker = startWorker('open');
		const cwd = await mkdtemp(join(tmpdir(), 'task-session-end-'));
		const controller = new AbortController();
		const meter = new ProviderSessionAdapter('claude', undefined);
		const runner = new ModuleTaskRunnerAdapter(async (_command, input) =>
			collectTaskProcess(worker.child, input, meter, quick)
		);
		const run = runner.run({ ...task('claude', controller.signal), cwd });
		run.catch(() => undefined);
		try {
			const left = await worker.left;
			expect(running(left)).toEqual(leftNames);
			const settled = await Promise.race([run.then(() => 'ended'), delay(3_000, 'still open')]);
			expect(settled).toBe('ended');
			expect(await run).toMatchObject({
				text: 'Done',
				usage: { reportedCostUsd: 0.02 },
				sessions: [{ status: 'succeeded' }]
			});
			await vi.waitFor(() => expect(running(left)).toEqual([]), { timeout: 2_000 });
		} finally {
			controller.abort();
			await stopWorker(worker);
			await run.catch(() => undefined);
			await rm(cwd, { recursive: true, force: true });
		}
	});

	it('stops a command in its own session when the turn is aborted', async () => {
		const worker = startWorker('silent');
		const controller = new AbortController();
		const meter = new ProviderSessionAdapter('claude', undefined);
		try {
			const collected = collectTaskProcess(
				worker.child,
				task('claude', controller.signal),
				meter,
				quick
			);
			const left = await worker.left;
			expect(running(left)).toEqual(leftNames);
			controller.abort();
			expect((await collected).stop).toBe('interrupted');
			await vi.waitFor(() => expect(running(left)).toEqual([]), { timeout: 2_000 });
		} finally {
			await stopWorker(worker);
		}
	});
});

describe('collectTaskProcess sessions left to end by themselves', () => {
	it('keeps the exit code of a worker that ends by itself after its result', async () => {
		const worker = startWorker('exits');
		const meter = new ProviderSessionAdapter('claude', undefined);
		try {
			const result = await collectTaskProcess(worker.child, task('claude'), meter, patient);
			expect(result).toMatchObject({ code: 3, stop: undefined });
			expect(result.stdout).toContain('"result":"Done"');
		} finally {
			await stopWorker(worker);
		}
	});

	it('leaves a Codex turn open after its last event', async () => {
		const child = fakeChild();
		const meter = new ProviderSessionAdapter('codex', undefined);
		const promise = collectTaskProcess(child, task('codex'), meter, quick);
		child.stdout.write('{"type":"turn.completed"}\n{"type":"result"}\n');
		expect(await Promise.race([promise, delay(200, 'still open')])).toBe('still open');
		child.emit('exit', 7);
		expect((await promise).code).toBe(7);
	});
});
