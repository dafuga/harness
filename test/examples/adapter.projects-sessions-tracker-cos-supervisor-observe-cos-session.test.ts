import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { observeCosSession } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/observeCosSession';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import { createTempDirectorySync } from '../support/temporary';

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: vi.fn()
}));

type Reply = { code: number; stdout: string; stderr: string };
type Case = { name: string; input: unknown } & ({ output: unknown } | { error: unknown });

const SESSION_ID = '12345678-1234-1234-1234-123456789abc';
const dirs: string[] = [];

beforeEach(() => {
	vi.clearAllMocks();
});

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function ok(stdout = ''): Reply {
	return { code: 0, stdout, stderr: '' };
}

function lines(...rows: string[]): string {
	return rows.map((row) => `${row}\n`).join('');
}

/** Answers each host command by its executable: tmux first, ps second. */
function answer(tmuxReply: Reply, psReply: Reply = ok()): void {
	vi.mocked(cosHostCommand).mockImplementation(async (_account, command) =>
		command[0] === '/fake/tmux' ? tmuxReply : psReply
	);
}

function fixture(): { home: string; options: never } {
	const home = realpathSync(createTempDirectorySync('cos-observe-'));
	dirs.push(home);
	mkdirSync(join(home, 'work'));
	const options = {
		session: 'cos',
		name: 'Chief of Staff',
		directory: join(home, 'work'),
		home,
		tmux: '/fake/tmux'
	} as never;
	return { home, options };
}

function writeRegistry(home: string, pid: number, content: string): void {
	const directory = join(home, '.claude', 'sessions');
	mkdirSync(directory, { recursive: true });
	writeFileSync(join(directory, `${pid}.json`), content);
}

async function failure(promise: Promise<unknown>): Promise<DOMException> {
	try {
		await promise;
	} catch (error) {
		return error as DOMException;
	}
	throw new Error('expected a rejection');
}

function record(state: string, cases: Case[]): void {
	const symbol = 'observeCosSession';
	const unitId = 'adapter.projects-sessions-tracker-cos-supervisor-observe-cos-session';
	const evidence = 'examples-cases';
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

test('alive-with-session-id', async () => {
	const { home, options } = fixture();
	const signal = new AbortController().signal;
	const psOutput = lines(
		'  100     1 -zsh',
		'  101   100 /bin/zsh run',
		'  102   101 /usr/local/bin/claude --resume'
	);
	answer({ code: 0, stdout: '100\n', stderr: '' }, ok(psOutput));
	writeRegistry(
		home,
		102,
		JSON.stringify({ sessionId: SESSION_ID, cwd: '/x', kind: 'interactive' })
	);
	const result = await observeCosSession(options, signal);
	expect(result).toEqual({ alive: true, sessionId: SESSION_ID, elsewhere: [] });
	const calls = vi.mocked(cosHostCommand).mock.calls;
	expect(calls[0][1]).toEqual([
		'/fake/tmux',
		'list-panes',
		'-s',
		'-t',
		'=cos:',
		'-F',
		'#{pane_pid}'
	]);
	expect(calls[0][2]).toBe(signal);
	expect(calls[1][1]).toEqual(['/bin/ps', '-axww', '-o', 'pid=,ppid=,command=']);
	record('alive-with-session-id', [
		{
			name: 'coding agent under the pane reports its conversation id',
			input: { paneOutput: '100\n', psOutput },
			output: result
		}
	]);
});

test('invalid-id-and-non-agent', async () => {
	const { home, options } = fixture();
	const signal = new AbortController().signal;
	const cases: Case[] = [];
	const pane = { code: 0, stdout: '100\n', stderr: '' };

	answer(pane, ok(lines('100 1 codex')));
	writeRegistry(home, 100, JSON.stringify({ sessionId: 'nope' }));
	const malformed = await observeCosSession(options, signal);
	expect(malformed).toEqual({ alive: true, elsewhere: [] });
	expect('sessionId' in malformed).toBe(false);
	cases.push({ name: 'malformed registry id is omitted', input: '100 1 codex', output: malformed });

	const notAgent = lines('100 1 -zsh', '101 100 vim claude-notes.md');
	answer(pane, ok(notAgent));
	const idle = await observeCosSession(options, signal);
	expect(idle).toEqual({ alive: false, elsewhere: [] });
	cases.push({ name: 'non-agent processes do not count', input: notAgent, output: idle });

	const cliPath = lines('100 1 node /opt/node_modules/@anthropic-ai/claude-code/cli.js');
	answer(pane, ok(cliPath));
	const cli = await observeCosSession(options, signal);
	expect(cli.alive).toBe(true);
	cases.push({ name: 'claude-code cli path counts as an agent', input: cliPath, output: cli });
	record('invalid-id-and-non-agent', cases);
});

test('missing-session-is-gone', async () => {
	const { options } = fixture();
	const signal = new AbortController().signal;
	const stderrs = [
		"can't find session: =cos",
		'no server running on /tmp/x',
		"can't find window: cos\n"
	];
	const cases: Case[] = [];
	for (const stderr of stderrs) {
		answer({ code: 1, stdout: '', stderr }, ok(''));
		const output = await observeCosSession(options, signal);
		expect(output).toEqual({ alive: false, elsewhere: [] });
		cases.push({ name: `tmux reports ${stderr.trim()}`, input: stderr.trim(), output });
	}
	record('missing-session-is-gone', cases);
});

test('unreadable-tmux-throws', async () => {
	const { options } = fixture();
	answer({ code: 1, stdout: '', stderr: 'permission denied\n' });
	const error = await failure(observeCosSession(options, new AbortController().signal));
	expect(error).toBeInstanceOf(DOMException);
	expect(error.name).toBe('OperationError');
	expect(error.message).toBe('Could not inspect tmux: permission denied');
	expect(vi.mocked(cosHostCommand).mock.calls.length).toBe(1);
	record('unreadable-tmux-throws', [
		{
			name: 'unreadable tmux throws and ps is not read',
			input: 'permission denied',
			error: error.message
		}
	]);
});

test('ps-failure-throws', async () => {
	const { options } = fixture();
	answer(ok(''), { code: 1, stdout: '', stderr: '' });
	const error = await failure(observeCosSession(options, new AbortController().signal));
	expect(error).toBeInstanceOf(DOMException);
	expect(error.name).toBe('OperationError');
	expect(error.message).toBe('Could not read the process table');
	record('ps-failure-throws', [
		{ name: 'failed process table read throws', input: 1, error: error.message }
	]);
});

test('elsewhere-by-name-or-directory', async () => {
	const { home, options } = fixture();
	const work = join(home, 'work');
	answer(
		{ code: 1, stdout: '', stderr: 'no sessions' },
		ok(
			lines(
				'200 1 claude --remote-control Chief of Staff --model x',
				'201 1 claude --remote-control Chief of Staffing',
				'202 1 claude',
				'203 1 claude',
				'204 1 claude --remote-control Chief of Staff'
			)
		)
	);
	writeRegistry(home, 202, JSON.stringify({ kind: 'interactive', cwd: work }));
	writeRegistry(home, 203, JSON.stringify({ kind: 'background', cwd: work }));
	writeRegistry(home, 201, '{half');
	const result = await observeCosSession(options, new AbortController().signal);
	expect(result).toEqual({ alive: false, elsewhere: [200, 202, 204] });
	record('elsewhere-by-name-or-directory', [
		{
			name: 'copies outside tmux found by name or interactive directory',
			input: 'Chief of Staff',
			output: result
		}
	]);
});
