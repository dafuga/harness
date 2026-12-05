import { execFile } from 'node:child_process';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

const unitId = 'adapter.projects-sessions-tracker-cos-supervisor-cos-host-command';
const symbol = 'cosHostCommand';
const home = '/home/fake';
const execFileMock = vi.mocked(execFile);

/** Makes the mocked execFile finish through its callback, which is its 4th argument. */
function finishWith(error: unknown, stdout = '', stderr = '') {
	execFileMock.mockImplementation(((...args: unknown[]) => {
		(args[3] as (e: unknown, o: string, s: string) => void)(error, stdout, stderr);
	}) as never);
}

/** Returns the arguments of the first execFile call. */
function firstCall() {
	const [file, args, options] = execFileMock.mock.calls[0] as unknown as [
		string,
		string[],
		{ env: Record<string, unknown>; cwd: string; timeout: number; maxBuffer: number }
	];
	return { file, args, options };
}

beforeEach(() => {
	execFileMock.mockReset();
});

afterEach(() => {
	vi.unstubAllEnvs();
});

test('clean environment passes only the built environment to the command', async () => {
	vi.stubEnv('USER', 'tester');
	vi.stubEnv('LOGNAME', 'logger');
	vi.stubEnv('SHELL', '/bin/fake');
	vi.stubEnv('TMUX_TMPDIR', '/tmp/fake-tmux');
	vi.stubEnv('FAKE_LEAK', '1');
	finishWith(null, 'out', 'err');
	const signal = new AbortController().signal;
	const result = await cosHostCommand({ home }, ['/bin/tool', 'a', 'b'], signal);
	expect(result).toEqual({ code: 0, stdout: 'out', stderr: 'err' });
	expect(execFileMock).toHaveBeenCalledTimes(1);
	const { file, args, options } = firstCall();
	expect(file).toBe('/bin/tool');
	expect(args).toEqual(['a', 'b']);
	expect(options).toEqual({
		env: {
			HOME: home,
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
	});
	expect(options.env).not.toHaveProperty('FAKE_LEAK');
	vi.unstubAllEnvs();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'clean-environment',
			evidence: 'examples-cases',
			file: 'clean-environment.json'
		},
		[
			{
				name: 'inherited FAKE_LEAK is dropped and only the built environment is passed',
				input: {
					home,
					command: ['/bin/tool', 'a', 'b'],
					inherited: {
						USER: 'tester',
						LOGNAME: 'logger',
						SHELL: '/bin/fake',
						TMUX_TMPDIR: '/tmp/fake-tmux',
						FAKE_LEAK: '1'
					}
				},
				output: {
					result: { code: 0, stdout: 'out', stderr: 'err' },
					file,
					args,
					env: options.env,
					cwd: options.cwd,
					timeout: options.timeout,
					maxBuffer: options.maxBuffer
				}
			}
		]
	);
});

test('LOGNAME falls back to USER and an unset TMUX_TMPDIR is omitted', async () => {
	vi.stubEnv('USER', 'tester');
	vi.stubEnv('LOGNAME', undefined);
	vi.stubEnv('TMUX_TMPDIR', undefined);
	finishWith(null);
	await cosHostCommand({ home }, ['/bin/tool'], new AbortController().signal);
	const { env } = firstCall().options;
	expect(env.LOGNAME).toBe('tester');
	expect(env).not.toHaveProperty('TMUX_TMPDIR');
	vi.unstubAllEnvs();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'logname-default-no-tmpdir',
			evidence: 'examples-cases',
			file: 'logname-default-no-tmpdir.json'
		},
		[
			{
				name: 'LOGNAME defaults to USER and TMUX_TMPDIR is omitted',
				input: { home, command: ['/bin/tool'], inherited: { USER: 'tester' } },
				output: { LOGNAME: env.LOGNAME, hasTmuxTmpdir: false }
			}
		]
	);
});

test('a non-zero exit resolves with its code', async () => {
	finishWith(Object.assign(new Error('x'), { code: 3 }), 'o', 'e');
	const result = await cosHostCommand({ home }, ['/bin/tool'], new AbortController().signal);
	expect(result).toEqual({ code: 3, stdout: 'o', stderr: 'e' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'nonzero-exit-resolves',
			evidence: 'examples-cases',
			file: 'nonzero-exit-resolves.json'
		},
		[
			{
				name: 'exit code 3 resolves with stdout and stderr',
				input: { home, command: ['/bin/tool'], exitCode: 3, stdout: 'o', stderr: 'e' },
				output: result
			}
		]
	);
});

test('a command that never ran rejects with the original error', async () => {
	const spawnError = Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
	finishWith(spawnError, '', '');
	await expect(
		cosHostCommand({ home }, ['/missing/tool'], new AbortController().signal)
	).rejects.toBe(spawnError);
	const killedError = Object.assign(new Error('killed'), { code: null });
	finishWith(killedError, '', '');
	await expect(cosHostCommand({ home }, ['/bin/tool'], new AbortController().signal)).rejects.toBe(
		killedError
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'never-ran-rejects',
			evidence: 'examples-cases',
			file: 'never-ran-rejects.json'
		},
		[
			{
				name: 'missing executable rejects with the spawn error',
				input: {
					home,
					command: ['/missing/tool'],
					failure: { code: 'ENOENT', message: 'spawn ENOENT' }
				},
				error: 'spawn ENOENT'
			},
			{
				name: 'killed command with a null code rejects with its error',
				input: { home, command: ['/bin/tool'], failure: { code: null, message: 'killed' } },
				error: 'killed'
			}
		]
	);
});
