import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import { observeCosSession } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/observeCosSession';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: vi.fn()
}));

const unitId = 'adapter.projects-sessions-tracker-cos-supervisor-observe-cos-session';
const symbol = 'observeCosSession';
const signal = new AbortController().signal;
const conversation = '12345678-1234-1234-1234-123456789abc';
const temporaryDirs: string[] = [];

afterEach(() => {
	for (const dir of temporaryDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
	vi.mocked(cosHostCommand).mockReset();
});

/** Records one state's cases under the standard examples evidence file. */
function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

/** A private home with a work directory; the registry directory is created on demand. */
function fixture() {
	const tmp = mkdtempSync(join(tmpdir(), 'cos-observe-'));
	temporaryDirs.push(tmp);
	mkdirSync(join(tmp, 'work'), { recursive: true });
	const options = {
		session: 'cos',
		name: 'Chief of Staff',
		directory: join(tmp, 'work'),
		home: tmp,
		tmux: '/fake/tmux'
	} as never;
	return { tmp, options };
}

function reply(code: number, stdout = '', stderr = '') {
	return { code, stdout, stderr };
}

function writeRegistry(tmp: string, file: string, text: string) {
	const directory = join(tmp, '.claude', 'sessions');
	mkdirSync(directory, { recursive: true });
	writeFileSync(join(directory, file), text);
}

/** Answers host commands by executable: the tmux and ps replies are fixed per test. */
function answerHost(tmux: ReturnType<typeof reply>, ps: ReturnType<typeof reply>) {
	vi.mocked(cosHostCommand).mockImplementation(async (_account, command) => {
		if (command[0] === '/fake/tmux') return tmux;
		if (command[0] === '/bin/ps') return ps;
		throw new Error(`Unexpected host command: ${command[0]}`);
	});
}

/** The name and message of the error a call rejects with. */
async function rejectionOf(run: () => Promise<unknown>) {
	try {
		await run();
	} catch (error) {
		const { name, message } = error as DOMException;
		return { name, message };
	}
	throw new Error('Expected the call to reject.');
}

/** A live tmux pane (pid 100) holding the given ps listing, with optional registry files. */
async function observeLive(psStdout: string, registry: Record<string, string> = {}) {
	const { tmp, options } = fixture();
	for (const [file, text] of Object.entries(registry)) writeRegistry(tmp, file, text);
	answerHost(reply(0, '100\n'), reply(0, psStdout));
	return observeCosSession(options, signal);
}

test('alive session reports its conversation id', async () => {
	const { tmp, options } = fixture();
	const registry = JSON.stringify({ sessionId: conversation, cwd: '/x', kind: 'interactive' });
	writeRegistry(tmp, '102.json', registry);
	const ps =
		'  100     1 -zsh\n  101   100 /bin/zsh run\n  102   101 /usr/local/bin/claude --resume\n';
	answerHost(reply(0, '100\n'), reply(0, ps));
	const result = await observeCosSession(options, signal);
	expect(result).toEqual({ alive: true, sessionId: conversation, elsewhere: [] });
	const calls = vi.mocked(cosHostCommand).mock.calls;
	expect(calls[0]).toEqual([
		options,
		['/fake/tmux', 'list-panes', '-s', '-t', '=cos:', '-F', '#{pane_pid}'],
		signal
	]);
	expect(calls[1][1]).toEqual(['/bin/ps', '-axww', '-o', 'pid=,ppid=,command=']);
	record('alive-with-session-id', [
		{
			name: 'agent under a tmux pane reports its conversation id',
			input: { tmux: '100', ps: ps.trimEnd(), registry: 'valid sessionId' },
			output: result
		}
	]);
});

test('malformed ids are omitted and non-agent processes do not count', async () => {
	const invalid = await observeLive('100 1 codex\n', { '100.json': '{"sessionId":"nope"}' });
	expect(invalid).toStrictEqual({ alive: true, elsewhere: [] });
	const notAgent = await observeLive('100 1 -zsh\n101 100 vim claude-notes.md\n');
	expect(notAgent).toStrictEqual({ alive: false, elsewhere: [] });
	const nodeCli = await observeLive(
		'100 1 node /opt/node_modules/@anthropic-ai/claude-code/cli.js\n'
	);
	expect(nodeCli.alive).toBe(true);
	record('invalid-id-and-non-agent', [
		{
			name: 'malformed registry id is omitted',
			input: { ps: '100 1 codex', registry: '{"sessionId":"nope"}' },
			output: invalid
		},
		{
			name: 'non-agent processes in the pane do not count',
			input: { ps: '100 1 -zsh; 101 100 vim claude-notes.md' },
			output: notAgent
		},
		{
			name: 'node running the claude-code package counts',
			input: { ps: '100 1 node /opt/node_modules/@anthropic-ai/claude-code/cli.js' },
			output: nodeCli
		}
	]);
});

test('missing tmux session reports not alive', async () => {
	const { options } = fixture();
	const missing = [
		reply(1, '', "can't find session: =cos"),
		reply(1, '', 'no server running on /tmp/x'),
		reply(1, '', "can't find window: cos\n")
	];
	const cases = [];
	for (const tmux of missing) {
		answerHost(tmux, reply(0, ''));
		const output = await observeCosSession(options, signal);
		expect(output).toStrictEqual({ alive: false, elsewhere: [] });
		cases.push({ name: `tmux says ${tmux.stderr.trim()}`, input: { tmux }, output });
	}
	record('missing-session-is-gone', cases);
});

test('unreadable tmux throws and the process table is not read', async () => {
	const { options } = fixture();
	answerHost(reply(1, '', 'permission denied\n'), reply(0, ''));
	const error = await rejectionOf(() => observeCosSession(options, signal));
	expect(error).toEqual({
		name: 'OperationError',
		message: 'Could not inspect tmux: permission denied'
	});
	expect(vi.mocked(cosHostCommand)).toHaveBeenCalledTimes(1);
	record('unreadable-tmux-throws', [
		{
			name: 'other tmux failure throws before ps is read',
			input: { tmux: 'permission denied' },
			error
		}
	]);
});

test('failed process table read throws', async () => {
	const { options } = fixture();
	answerHost(reply(0, ''), reply(1, '', ''));
	const error = await rejectionOf(() => observeCosSession(options, signal));
	expect(error).toEqual({ name: 'OperationError', message: 'Could not read the process table' });
	record('ps-failure-throws', [
		{ name: 'ps exits non-zero with no output', input: { ps: 'exit 1' }, error }
	]);
});

test('copies outside tmux are found by name or working directory', async () => {
	const { tmp, options } = fixture();
	const cwd = realpathSync(join(tmp, 'work'));
	writeRegistry(tmp, '202.json', JSON.stringify({ kind: 'interactive', cwd }));
	writeRegistry(tmp, '203.json', JSON.stringify({ kind: 'background', cwd }));
	writeRegistry(tmp, '201.json', '{half');
	const ps = [
		'200 1 claude --remote-control Chief of Staff --model x',
		'201 1 claude --remote-control Chief of Staffing',
		'202 1 claude',
		'203 1 claude',
		'204 1 claude --remote-control Chief of Staff'
	].join('\n');
	answerHost(reply(1, '', 'no sessions'), reply(0, ps));
	const result = await observeCosSession(options, signal);
	expect(result).toStrictEqual({ alive: false, elsewhere: [200, 202, 204] });
	record('elsewhere-by-name-or-directory', [
		{
			name: 'name, interactive cwd, and exact name match are found',
			input: { ps, tmux: 'no sessions' },
			output: result
		}
	]);
});
