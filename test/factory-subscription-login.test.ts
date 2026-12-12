import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import type { BoundedCommandOptions } from '../src/adapters/execution-runtimes/BoundedCommandAdapter.types';
import {
	BoundedCommandFailure,
	timeoutFailure
} from '../src/adapters/execution-runtimes/bounded-command-adapter/commandFailure';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

// Never enter the provider transport, even on a successful status.
const { boundary, stop } = vi.hoisted(() => ({
	boundary: vi.fn(),
	stop: new Error('Reached provider boundary')
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunExit101Json', () => ({
	subscriptionAnswer: boundary
}));

const approved = 'Logged in using ChatGPT';
const privateText = 'PRIVATE_DO_NOT_EMIT';
const prefix = 'E_MODEL_AUTH: Factory calls require a ChatGPT login in Codex.';
const call = liveModelCaller(process.cwd());
const input = {
	stepId: 'test-part-and-eye-review',
	model: 'gpt-6-luna',
	effort: 'medium',
	prompt: privateText,
	maxBudgetUsd: 1,
	schema: z.object({ ok: z.boolean() })
};

afterEach(() => {
	vi.restoreAllMocks();
	boundary.mockReset();
});

function observed(options: BoundedCommandOptions, status: number, mode: string) {
	const child = Object.assign(new EventEmitter(), {
		stdout: new EventEmitter(),
		stderr: new EventEmitter()
	});
	options.onSpawn?.(child as unknown as ChildProcess);
	if (mode === 'signal') child.emit('exit', null, 'SIGTERM');
	else child.emit('exit', status, null);
	if (mode !== 'open-out') child.stdout.emit('end');
	if (mode !== 'open-err') child.stderr.emit('end');
	if (mode !== 'open-child') child.emit('close', status, null);
}

function result(stderr = '', stdout = '', code = 0) {
	return { stderr, stdout: Buffer.from(stdout), code };
}

async function probe(answer: ReturnType<typeof result> | Error, mode = 'closed') {
	boundary.mockRejectedValue(stop);
	const run = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockImplementation(async (_cmd, _args, options = {}) => {
			if (answer instanceof Error) throw answer;
			observed(options, answer.code, mode);
			return answer;
		});
	const error = await call(input).catch((e) => e);
	expect(run).toHaveBeenCalledTimes(1);
	const [command, args, options] = run.mock.calls[0];
	expect(command).toBe('codex');
	expect(args).toEqual(['login', 'status']);
	expect(options?.timeoutMs).toBe(10000);
	expect(options?.env).toEqual({
		NODE_OPTIONS: undefined,
		NODE_PATH: undefined,
		BUN_OPTIONS: undefined
	});
	expect(options?.input).toBeUndefined();
	expect(options?.cwd).toBeTruthy();
	expect(existsSync(options!.cwd!)).toBe(false);
	return error;
}

function authFailure(error: Error, category: string) {
	expect(boundary).not.toHaveBeenCalled();
	expect(error).toMatchObject({ code: 'E_MODEL_AUTH' });
	expect(error.message).toContain(prefix);
	expect(error.message).toContain('category=' + category + ' ');
	expect(error.message).toMatch(/elapsedMs=\d+/);
	expect(error.message).not.toMatch(/PRIVATE|\.local|SIGTERM/);
	expect(error).not.toHaveProperty('cause');
	expect(Object.keys(error)).toEqual(['code']);
}

test.each(['stdout', 'stderr'])(
	'exact trimmed ChatGPT status on %s reaches only the stub',
	async (stream) => {
		const answer =
			stream === 'stdout' ? result('', approved + '\n') : result('  ' + approved + '\r\n');
		expect(await probe(answer)).toBe(stop);
		expect(boundary).toHaveBeenCalledTimes(1);
	}
);

test.each([
	['empty_status', result()],
	['empty_status', result(' \r\n', '\t')],
	['status_mismatch', result(approved, privateText)],
	['status_mismatch', result(privateText, approved)],
	['status_mismatch', result(approved.toLowerCase())],
	['status_mismatch', result('non-ChatGPT method')],
	['nonzero_exit', result(approved, '', 7)],
	['nonzero_exit', result('é', privateText, 1)]
] as const)('reports only bounded %s evidence %#', async (category, answer) => {
	const error = await probe(answer);
	authFailure(error, category);
	expect(error.message).toContain('exit=' + answer.code + ' ');
	expect(error.message).toContain('stdoutBytes=' + answer.stdout.length + ' ');
	expect(error.message).toContain('stderrBytes=' + Buffer.byteLength(answer.stderr) + ' ');
	expect(error.message).not.toContain(approved);
});

test.each(['open-out', 'open-err', 'open-child', 'signal'])(
	'fails closed on %s despite matching bytes',
	async (mode) => {
		const error = await probe(result(approved), mode);
		authFailure(error, mode === 'signal' ? 'signal' : 'incomplete_capture');
		expect(error.message).toContain('stdoutEof=' + String(mode !== 'open-out'));
		expect(error.message).toContain('stderrEof=' + String(mode !== 'open-err'));
		expect(error.message).toContain('closed=' + String(mode !== 'open-child'));
	}
);

function failure(message: string, code?: string) {
	return new BoundedCommandFailure(message, Buffer.from(privateText), privateText, code);
}
test.each([
	['timeout', failure(timeoutFailure('codex', 10000).message)],
	['output_limit', failure('Command output limit exceeded.')],
	['launch', failure(privateText, 'ENOENT')],
	['resource_limit', failure(privateText, 'EMFILE')],
	['launch', Object.assign(new Error(privateText), { code: 'EACCES' })],
	['adapter_error', failure(privateText, 'UNKNOWN_PRIVATE')],
	['adapter_error', new Error(privateText)]
] as const)(
	'distinguishes %s without propagating adapter details %#',
	async (category, rejection) => {
		const error = await probe(rejection);
		authFailure(error, category);
		expect(error.message).not.toContain('exit=');
		if (rejection instanceof BoundedCommandFailure) {
			expect(error.message).toContain('stdoutBytes=' + rejection.stdout.length + ' ');
			expect(error.message).toContain('stderrBytes=' + Buffer.byteLength(rejection.stderr) + ' ');
		}
	}
);
