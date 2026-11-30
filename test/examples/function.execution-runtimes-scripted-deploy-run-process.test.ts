import { execFile } from 'node:child_process';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { runProcess } from '../../src/core/execution-runtimes/scripted-deploy/runProcess';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

/** Records the cases for one contract state of runProcess. */
function recordState(state: string, cases: Parameters<typeof recordExampleCases>[1]): boolean {
	return recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-run-process',
			symbol: 'runProcess',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

/** Replaces execFile with a fake that stores its callback and config and returns a stdin double. */
function fakeExecFile() {
	const fake = {
		callback: undefined as ((error: unknown, stdout?: unknown) => void) | undefined,
		config: undefined as Record<string, unknown> | undefined,
		stdin: { on: vi.fn(), end: vi.fn() }
	};
	vi.mocked(execFile).mockReset();
	vi.mocked(execFile).mockImplementation(((
		_file: unknown,
		_args: unknown,
		config: unknown,
		callback: (error: unknown, stdout?: unknown) => void
	) => {
		fake.callback = callback;
		fake.config = config as Record<string, unknown>;
		return { stdin: fake.stdin };
	}) as never);
	return fake;
}

/** Runs runProcess against a fake execFile that fails with the given error and returns the message. */
async function failureMessage(error: unknown): Promise<string> {
	const fake = fakeExecFile();
	const pending = runProcess('tool', [], { description: 'Fake step' });
	fake.callback?.(error);
	return pending.then(
		() => 'resolved',
		(caught: unknown) => (caught as Error).message
	);
}

test('runProcess resolves with stdout as a string', async () => {
	const fake = fakeExecFile();
	const pending = runProcess('tool', ['a'], { description: 'Fake step' });
	fake.callback?.(null, Buffer.from('out\n'));
	const stdout = await pending;
	expect(stdout).toBe('out\n');
	expect(execFile).toHaveBeenCalledWith('tool', ['a'], expect.any(Object), expect.any(Function));
	expect(fake.stdin.end).toHaveBeenCalledWith(undefined);
	recordState('resolves-stdout', [
		{
			name: 'stdout buffer resolves as text',
			input: { file: 'tool', args: ['a'], description: 'Fake step' },
			output: stdout
		}
	]);
});

test('runProcess uses defaults and a scrubbed environment', async () => {
	vi.stubEnv('FAKE_EXTRA', 'x');
	try {
		const fake = fakeExecFile();
		const pending = runProcess('tool', [], { description: 'Fake step' });
		fake.callback?.(null, '');
		await pending;
		const config = fake.config ?? {};
		expect(config).toEqual({
			encoding: 'utf8',
			cwd: undefined,
			timeout: 30000,
			maxBuffer: 1048576,
			killSignal: 'SIGKILL',
			signal: undefined,
			env: {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				GIT_TERMINAL_PROMPT: '0',
				NO_COLOR: '1'
			}
		});
		expect(config.env).not.toHaveProperty('FAKE_EXTRA');
		recordState('scrubbed-config', [
			{
				name: 'default options with only allowlisted environment keys',
				input: { description: 'Fake step', extraEnv: 'FAKE_EXTRA' },
				output: {
					encoding: config.encoding,
					timeout: config.timeout,
					maxBuffer: config.maxBuffer,
					killSignal: config.killSignal,
					envKeys: Object.keys(config.env as object).sort(),
					envHasExtra: 'FAKE_EXTRA' in (config.env as object)
				}
			}
		]);
	} finally {
		vi.unstubAllEnvs();
	}
});

test('runProcess forwards cwd, timeout and signal', async () => {
	const controller = new AbortController();
	const fake = fakeExecFile();
	const pending = runProcess('tool', [], {
		description: 'd',
		cwd: '/fake',
		timeout: 5,
		signal: controller.signal
	});
	fake.callback?.(null, '');
	await pending;
	expect(fake.config?.cwd).toBe('/fake');
	expect(fake.config?.timeout).toBe(5);
	expect(fake.config?.signal).toBe(controller.signal);
	recordState('overrides', [
		{
			name: 'cwd, timeout and signal reach execFile unchanged',
			input: { description: 'd', cwd: '/fake', timeout: 5, signal: 'AbortSignal' },
			output: {
				cwd: fake.config?.cwd,
				timeout: fake.config?.timeout,
				sameSignal: fake.config?.signal === controller.signal
			}
		}
	]);
});

test('runProcess writes stdin as one JSON line and ignores stdin errors', async () => {
	const objectRun = fakeExecFile();
	const objectPending = runProcess('tool', [], { description: 'Fake step', stdin: { a: 1 } });
	objectRun.callback?.(null, '');
	await objectPending;
	expect(objectRun.stdin.end).toHaveBeenCalledWith('{"a":1}\n');
	expect(objectRun.stdin.on).toHaveBeenCalledWith('error', expect.any(Function));
	const onError = objectRun.stdin.on.mock.calls.find(([event]) => event === 'error')?.[1] as
		| ((error: Error) => void)
		| undefined;
	expect(() => onError?.(new Error('EPIPE'))).not.toThrow();

	const nullRun = fakeExecFile();
	const nullPending = runProcess('tool', [], { description: 'Fake step', stdin: null });
	nullRun.callback?.(null, '');
	await nullPending;
	expect(nullRun.stdin.end).toHaveBeenCalledWith('null\n');
	recordState('stdin-json', [
		{
			name: 'object stdin is written as one JSON line',
			input: { stdin: { a: 1 } },
			output: objectRun.stdin.end.mock.calls[0]?.[0]
		},
		{
			name: 'null stdin is written as JSON null',
			input: { stdin: null },
			output: nullRun.stdin.end.mock.calls[0]?.[0]
		}
	]);
});

test('runProcess failures report only the description and exit code or signal', async () => {
	const withCode = await failureMessage(Object.assign(new Error('secret-ish output'), { code: 2 }));
	const withSignal = await failureMessage(
		Object.assign(new Error('killed'), { code: null, signal: 'SIGKILL' })
	);
	const withNeither = await failureMessage(new Error('plain failure'));
	expect(withCode).toBe('Fake step failed (exit 2).');
	expect(withSignal).toBe('Fake step failed (exit SIGKILL).');
	expect(withNeither).toBe('Fake step failed (exit unknown).');
	recordState('failure-message', [
		{
			name: 'exit code is reported without stderr text',
			input: { code: 2, message: 'secret-ish output' },
			error: withCode
		},
		{
			name: 'signal is reported when no exit code exists',
			input: { code: null, signal: 'SIGKILL' },
			error: withSignal
		},
		{
			name: 'unknown exit is reported when neither exists',
			input: { message: 'plain failure' },
			error: withNeither
		}
	]);
});
