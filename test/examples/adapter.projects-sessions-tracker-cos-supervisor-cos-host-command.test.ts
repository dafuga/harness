import { execFile } from 'node:child_process';
import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

type ExecCallback = (error: unknown, stdout: string, stderr: string) => void;
type ExecCall = [string, string[], { env: Record<string, string>; signal: AbortSignal }];

const execFileMock = vi.mocked(execFile);

function respondWith(error: unknown, stdout = '', stderr = ''): void {
	execFileMock.mockImplementation((...args: unknown[]) => {
		const callback = args[args.length - 1] as ExecCallback;
		callback(error, stdout, stderr);
		return undefined as never;
	});
}

function lastCall(): ExecCall {
	return execFileMock.mock.calls[0] as unknown as ExecCall;
}

afterEach(() => {
	vi.unstubAllEnvs();
	execFileMock.mockReset();
});

test('the command runs with a built environment and nothing else inherited', async () => {
	vi.stubEnv('USER', 'tester');
	vi.stubEnv('LOGNAME', 'logger');
	vi.stubEnv('SHELL', '/bin/fake');
	vi.stubEnv('TMUX_TMPDIR', '/tmp/fake-tmux');
	vi.stubEnv('FAKE_LEAK', '1');
	respondWith(null, 'out', 'err');
	const signal = new AbortController().signal;
	const result = await cosHostCommand({ home: '/home/fake' }, ['/bin/tool', 'a', 'b'], signal);
	expect(result).toEqual({ code: 0, stdout: 'out', stderr: 'err' });
	const [file, args, options] = lastCall();
	expect(file).toBe('/bin/tool');
	expect(args).toEqual(['a', 'b']);
	expect(options).toEqual({
		env: {
			HOME: '/home/fake',
			USER: 'tester',
			LOGNAME: 'logger',
			SHELL: '/bin/fake',
			PATH: '/home/fake/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
			LANG: 'en_US.UTF-8',
			TERM: 'xterm-256color',
			TMUX_TMPDIR: '/tmp/fake-tmux'
		},
		cwd: '/',
		signal,
		timeout: 30000,
		maxBuffer: 16777216
	} as never);
	expect(options.env).not.toHaveProperty('FAKE_LEAK');
	recordExampleCases(
		{
			unitId: 'adapter.projects-sessions-tracker-cos-supervisor-cos-host-command',
			symbol: 'cosHostCommand',
			state: 'clean-environment',
			evidence: 'examples-cases',
			file: 'clean-environment.json'
		},
		[
			{
				name: 'env is rebuilt from the account home and allowlisted variables',
				input: ['/bin/tool', 'a', 'b'],
				output: { code: 0, stdout: 'out', stderr: 'err' }
			}
		]
	);
});

test('LOGNAME falls back to USER and an unset TMUX_TMPDIR is omitted', async () => {
	vi.stubEnv('USER', 'tester');
	vi.stubEnv('LOGNAME', undefined);
	vi.stubEnv('TMUX_TMPDIR', undefined);
	respondWith(null);
	await cosHostCommand({ home: '/home/fake' }, ['/bin/tool'], new AbortController().signal);
	const [, , options] = lastCall();
	expect(options.env.LOGNAME).toBe('tester');
	expect(options.env).not.toHaveProperty('TMUX_TMPDIR');
	recordExampleCases(
		{
			unitId: 'adapter.projects-sessions-tracker-cos-supervisor-cos-host-command',
			symbol: 'cosHostCommand',
			state: 'logname-default-no-tmpdir',
			evidence: 'examples-cases',
			file: 'logname-default-no-tmpdir.json'
		},
		[
			{
				name: 'LOGNAME defaults to USER and TMUX_TMPDIR is omitted',
				input: ['/bin/tool'],
				output: 'LOGNAME=tester'
			}
		]
	);
});

test('A non-zero exit resolves with its code', async () => {
	respondWith(Object.assign(new Error('x'), { code: 3 }), 'o', 'e');
	const result = await cosHostCommand(
		{ home: '/home/fake' },
		['/bin/tool'],
		new AbortController().signal
	);
	expect(result).toEqual({ code: 3, stdout: 'o', stderr: 'e' });
	recordExampleCases(
		{
			unitId: 'adapter.projects-sessions-tracker-cos-supervisor-cos-host-command',
			symbol: 'cosHostCommand',
			state: 'nonzero-exit-resolves',
			evidence: 'examples-cases',
			file: 'nonzero-exit-resolves.json'
		},
		[
			{
				name: 'exit code 3 resolves with stdout and stderr',
				input: ['/bin/tool'],
				output: { code: 3, stdout: 'o', stderr: 'e' }
			}
		]
	);
});

test('A command that never ran rejects with the original error', async () => {
	const spawnError = Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
	respondWith(spawnError);
	const signal = new AbortController().signal;
	await expect(cosHostCommand({ home: '/home/fake' }, ['/missing/tool'], signal)).rejects.toBe(
		spawnError
	);
	const killedError = Object.assign(new Error('killed'), { code: null });
	respondWith(killedError);
	await expect(cosHostCommand({ home: '/home/fake' }, ['/bin/tool'], signal)).rejects.toBe(
		killedError
	);
	recordExampleCases(
		{
			unitId: 'adapter.projects-sessions-tracker-cos-supervisor-cos-host-command',
			symbol: 'cosHostCommand',
			state: 'never-ran-rejects',
			evidence: 'examples-cases',
			file: 'never-ran-rejects.json'
		},
		[
			{
				name: 'spawn ENOENT rejects with the same error',
				input: ['/missing/tool'],
				error: 'spawn ENOENT'
			},
			{
				name: 'killed command with null code rejects with the same error',
				input: ['/bin/tool'],
				error: 'killed'
			}
		]
	);
});
