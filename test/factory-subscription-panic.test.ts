import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

afterEach(() => {
	vi.restoreAllMocks();
});

const secret = 'PRIVATE_FIXTURE';
const header = "thread 'worker_PRIVATE_FIXTURE' (72825) panicked at ";
const frame = header + 'core/src/client.rs:1234:56:';
const message = 'called `Result::unwrap()` on an `Err` value: ' + secret;

async function diagnostic(
	stderr: string,
	images = 0,
	model = 'gpt-6-luna',
	{ code = 101, prompt = secret } = {}
) {
	let attempts = 0;
	const run = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockImplementation(async (_cmd, args = []) => {
			if (args[0] === 'login')
				return { code: 0, stdout: Buffer.alloc(0), stderr: 'Logged in using ChatGPT' };
			attempts++;
			return { code, stdout: Buffer.from(secret), stderr };
		});
	const request = {
		stepId: 'plan-sections',
		prompt,
		model,
		effort: 'medium',
		maxBudgetUsd: 1,
		schema: z.object({ result: z.string() }),
		images: Array(images).fill('aW1hZ2U=')
	};
	const result = await liveModelCaller(process.cwd())(request).catch((e: Error) => e);
	expect(result).toBeInstanceOf(Error);
	expect(result).toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(attempts).toBe(1);
	expect(run).toHaveBeenCalledTimes(2);
	expect(String(result)).not.toMatch(/PRIVATE|src|client\.rs|unwrap|72825|Bearer|Users|\.cargo/);
	expect(String(result).length).toBeLessThan(160);
	run.mockRestore();
	return String(result);
}

it.each([
	['gpt-6-luna', 0],
	['gpt-6.1-terra', 3]
] as const)(
	'reports a recognizable Rust panic for %s without repeating its payload',
	async (model, n) => {
		const text =
			'user\n' +
			secret.repeat(7000) +
			'\n\x1b[31m' +
			frame +
			'\x1b[0m\r\n' +
			message +
			'\nERROR: task failed';
		expect(await diagnostic(text, n, model)).toMatch(
			/Rust panic.*core 1234:56.*exit 101, \d+ bytes, /
		);
	}
);

it.each([
	['execution stopped ' + secret],
	['error: thread panicked at ' + secret],
	['user\n' + frame + '\n' + message]
])('keeps an unexplained 101 inconclusive %#', async (stderr) => {
	const prompt = stderr.startsWith('user') ? stderr.slice(5) : secret;
	expect(await diagnostic(stderr, 0, 'gpt-6-luna', { prompt })).toMatch(/inconclusive.*exit 101/);
});

it.each([
	'/Users/PRIVATE_FIXTURE/core/src/client.rs:300:4:',
	'unknown/src/private.rs:300:4:',
	'core/src/../private.rs:300:4:',
	'core/src/client.rs:9999999999999:4:'
])('withholds untrusted panic coordinates %#', async (path) => {
	const result = await diagnostic(header + path + '\n' + secret);
	expect(result).toContain('Rust panic');
	expect(result).not.toMatch(/300:4|9999|core|private/);
});

it('prioritizes panic over a model-unavailable trailer without attempting another model', async () => {
	expect(
		await diagnostic(header + 'codex-rs/exec/src/lib.rs:91:7:\nERROR: model is unavailable')
	).toContain('exec 91:7');
});

it('keeps normal non-panic failures and explicit CLI diagnoses distinct', async () => {
	expect(await diagnostic('ERROR: invalid JSON schema ' + secret)).toMatch(
		/schema rejected.*exit 101/
	);
	expect(
		await diagnostic(frame + '\nERROR: database is locked', 0, 'gpt-6-luna', { code: 17 })
	).toMatch(/local state busy.*exit 17/);
});

it.each([
	['byte index 399 is not a char boundary', 'string boundary'],
	['called `Option::unwrap()` on a `None` value', 'missing value'],
	['index out of bounds: the len is 0 but the index is 5', 'index out of bounds'],
	[message, 'failed result']
])('reduces common Rust panic messages to fixed categories %#', async (payload, kind) => {
	const result = await diagnostic(
		"thread 'main' panicked at app-server/src/transport.rs:53:11:\n" + payload + ' ' + secret
	);
	expect(result).toContain('app-server 53:11');
	expect(result).toContain(kind);
});
