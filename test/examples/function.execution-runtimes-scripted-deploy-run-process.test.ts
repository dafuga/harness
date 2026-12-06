import { beforeEach, test, vi } from 'vitest';
import { execFile } from 'node:child_process';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { runProcess } from '../../src/core/execution-runtimes/scripted-deploy/runProcess';
import type { ExecCallback } from './function.execution-runtimes-scripted-deploy-run-process.test.types';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

const UNIT = 'function.execution-runtimes-scripted-deploy-run-process';

function stubExec() {
	let callback: ExecCallback = () => {};
	const child = { stdin: { on: vi.fn(), end: vi.fn() } };
	vi.mocked(execFile).mockImplementation(((
		_file: unknown,
		_args: unknown,
		_config: unknown,
		cb: unknown
	) => {
		callback = cb as ExecCallback;
		return child;
	}) as never);
	return { child, finish: (error: unknown, stdout: unknown = '') => callback(error, stdout) };
}

function lastConfig(): Record<string, unknown> {
	const calls = vi.mocked(execFile).mock.calls;
	return calls[calls.length - 1][2] as Record<string, unknown>;
}

async function rejectionMessage(promise: Promise<string>): Promise<string> {
	return promise.then(
		() => '',
		(error: Error) => error.message
	);
}

beforeEach(() => {
	vi.mocked(execFile).mockReset();
});

test('runProcess resolves with stdout as a string', async () => {
	const { child, finish } = stubExec();
	const promise = runProcess('tool', ['a'], { description: 'Fake step' });
	finish(null, Buffer.from('out\n'));
	const result = await promise;
	expect(result).toBe('out\n');
	expect(execFile).toHaveBeenCalledWith('tool', ['a'], expect.any(Object), expect.any(Function));
	expect(child.stdin.end).toHaveBeenCalledWith(undefined);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'runProcess',
			state: 'resolves-stdout',
			evidence: 'examples-cases',
			file: 'resolves-stdout.json'
		},
		[{ name: 'stdout resolves as a string', input: { file: 'tool', args: ['a'] }, output: result }]
	);
});

test('runProcess uses defaults and a scrubbed environment', async () => {
	const { finish } = stubExec();
	vi.stubEnv('FAKE_EXTRA', 'x');
	try {
		const promise = runProcess('tool', ['a'], { description: 'Fake step' });
		finish(null, '');
		await promise;
		const config = lastConfig();
		const expected = {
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
		};
		expect(config).toEqual(expected);
		expect(config.env as object).not.toHaveProperty('FAKE_EXTRA');
		recordExampleCases(
			{
				unitId: UNIT,
				symbol: 'runProcess',
				state: 'scrubbed-config',
				evidence: 'examples-cases',
				file: 'scrubbed-config.json'
			},
			[{ name: 'defaults and scrubbed env', input: { file: 'tool' }, output: { timeout: 30000 } }]
		);
	} finally {
		vi.unstubAllEnvs();
	}
});

test('runProcess forwards cwd, timeout and signal', async () => {
	const { finish } = stubExec();
	const ac = new AbortController();
	const promise = runProcess('tool', [], {
		description: 'd',
		cwd: '/fake',
		timeout: 5,
		signal: ac.signal
	});
	finish(null, '');
	await promise;
	const config = lastConfig();
	expect(config.cwd).toBe('/fake');
	expect(config.timeout).toBe(5);
	expect(config.signal).toBe(ac.signal);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'runProcess',
			state: 'overrides',
			evidence: 'examples-cases',
			file: 'overrides.json'
		},
		[
			{
				name: 'cwd timeout signal forwarded',
				input: { cwd: '/fake', timeout: 5 },
				output: { cwd: '/fake', timeout: 5 }
			}
		]
	);
});

test('runProcess writes stdin as one JSON line and ignores stdin errors', async () => {
	const first = stubExec();
	const objectPromise = runProcess('tool', [], { description: 'd', stdin: { a: 1 } });
	first.finish(null, '');
	await objectPromise;
	expect(first.child.stdin.end).toHaveBeenCalledWith('{"a":1}\n');

	const second = stubExec();
	const nullPromise = runProcess('tool', [], { description: 'd', stdin: null });
	second.finish(null, '');
	await nullPromise;
	expect(second.child.stdin.end).toHaveBeenCalledWith('null\n');

	const onError = second.child.stdin.on.mock.calls.find(([event]) => event === 'error');
	expect(onError).toBeDefined();
	expect(() => (onError as [string, (e: Error) => void])[1](new Error('EPIPE'))).not.toThrow();
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'runProcess',
			state: 'stdin-json',
			evidence: 'examples-cases',
			file: 'stdin-json.json'
		},
		[
			{ name: 'object stdin as JSON line', input: { a: 1 }, output: '{"a":1}\n' },
			{ name: 'null stdin as JSON line', input: null, output: 'null\n' }
		]
	);
});

test('runProcess failures report only the description and exit code or signal', async () => {
	const exitCase = stubExec();
	const exitPromise = runProcess('tool', [], { description: 'Fake step' });
	exitCase.finish(Object.assign(new Error('secret-ish output'), { code: 2 }), '');
	const exitMessage = await rejectionMessage(exitPromise);
	expect(exitMessage).toBe('Fake step failed (exit 2).');

	const signalCase = stubExec();
	const signalPromise = runProcess('tool', [], { description: 'Fake step' });
	signalCase.finish({ code: null, signal: 'SIGKILL' }, '');
	const signalMessage = await rejectionMessage(signalPromise);
	expect(signalMessage).toBe('Fake step failed (exit SIGKILL).');

	const unknownCase = stubExec();
	const unknownPromise = runProcess('tool', [], { description: 'Fake step' });
	unknownCase.finish({}, '');
	const unknownMessage = await rejectionMessage(unknownPromise);
	expect(unknownMessage).toBe('Fake step failed (exit unknown).');
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'runProcess',
			state: 'failure-message',
			evidence: 'examples-cases',
			file: 'failure-message.json'
		},
		[
			{ name: 'exit code reported', input: { code: 2 }, error: exitMessage },
			{ name: 'signal reported', input: { signal: 'SIGKILL' }, error: signalMessage },
			{ name: 'unknown when neither', input: {}, error: unknownMessage }
		]
	);
});
