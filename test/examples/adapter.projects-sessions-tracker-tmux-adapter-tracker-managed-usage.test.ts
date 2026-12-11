import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerManagedUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedUsage';
import { trackerManagedClaudeUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedClaudeUsage';
import { trackerManagedCodexUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedCodexUsage';
import { trackerManagedGeminiUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiUsage';

const readers = vi.hoisted(() => ({
	claude: vi.fn(async () => 'claude-u'),
	codex: vi.fn(async () => 'codex-u'),
	gemini: vi.fn(async () => 'gemini-u')
}));

vi.mock(
	'../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedClaudeUsage',
	() => ({
		trackerManagedClaudeUsage: vi.fn(() => readers.claude)
	})
);

vi.mock(
	'../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedCodexUsage',
	() => ({
		trackerManagedCodexUsage: vi.fn(() => readers.codex)
	})
);

vi.mock(
	'../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiUsage',
	() => ({
		trackerManagedGeminiUsage: vi.fn(() => readers.gemini)
	})
);

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-usage';
const symbol = 'trackerManagedUsage';
const signal = new AbortController().signal;

function dispatcher() {
	const read = trackerManagedUsage('/dir', undefined, []);
	if (!read) throw new Error('dispatcher not built');
	return read;
}

beforeEach(() => {
	vi.clearAllMocks();
});

afterEach(() => {
	vi.clearAllMocks();
});

test('factories are configured once with their roots', () => {
	trackerManagedUsage('/dir', 'prof', ['/r']);
	expect(trackerManagedCodexUsage).toHaveBeenCalledWith('/dir', 'prof', ['/r']);
	expect(trackerManagedClaudeUsage).toHaveBeenCalledWith(join(homedir(), '.claude', 'projects'));
	expect(trackerManagedGeminiUsage).toHaveBeenCalledWith();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'factories-configured',
			evidence: 'examples-cases',
			file: 'factories-configured.json'
		},
		[
			{
				name: 'codex reader receives directory, profile and roots',
				input: { directory: '/dir', profile: 'prof', transcriptRoots: ['/r'] },
				output: { codexArgs: ['/dir', 'prof', ['/r']] }
			},
			{
				name: 'claude reader receives the service user projects directory',
				input: { directory: '/dir', profile: 'prof', transcriptRoots: ['/r'] },
				output: { claudeArgs: [join(homedir(), '.claude', 'projects')] }
			},
			{
				name: 'gemini reader receives no arguments',
				input: { directory: '/dir', profile: 'prof', transcriptRoots: ['/r'] },
				output: { geminiArgs: [] }
			}
		]
	);
});

test('read dispatches each run to the reader for its cli', async () => {
	const read = dispatcher();
	const claudeRun = { cli: 'claude' } as never;
	const geminiRun = { cli: 'gemini' } as never;
	const codexRun = { cli: 'codex' } as never;
	const results = [
		await read(claudeRun, signal),
		await read(geminiRun, signal),
		await read(codexRun, signal)
	];
	expect(results).toEqual(['claude-u', 'gemini-u', 'codex-u']);
	expect(readers.claude).toHaveBeenCalledWith(claudeRun, signal);
	expect(readers.gemini).toHaveBeenCalledWith(geminiRun, signal);
	expect(readers.codex).toHaveBeenCalledWith(codexRun, signal);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'dispatch-by-cli',
			evidence: 'examples-cases',
			file: 'dispatch-by-cli.json'
		},
		[
			{
				name: 'claude run resolves to the claude reader',
				input: { cli: 'claude' },
				output: 'claude-u'
			},
			{
				name: 'gemini run resolves to the gemini reader',
				input: { cli: 'gemini' },
				output: 'gemini-u'
			},
			{ name: 'codex run resolves to the codex reader', input: { cli: 'codex' }, output: 'codex-u' }
		]
	);
});

test('a run without a codex reader yields undefined', async () => {
	vi.mocked(trackerManagedCodexUsage).mockReturnValueOnce(undefined);
	const read = dispatcher();
	const codexRun = { cli: 'codex' } as never;
	const result = await read(codexRun, signal);
	expect(result).toBeUndefined();
	expect(readers.claude).not.toHaveBeenCalled();
	expect(readers.gemini).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'no-codex-reader',
			evidence: 'examples-cases',
			file: 'no-codex-reader.json'
		},
		[
			{
				name: 'codex run without a codex reader resolves undefined',
				input: { cli: 'codex' },
				output: undefined
			}
		]
	);
});
