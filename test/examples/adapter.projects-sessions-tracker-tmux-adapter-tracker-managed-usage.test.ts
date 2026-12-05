/**
 * Examples for trackerManagedUsage. Each reader factory is replaced by a stub that returns a
 * reader resolving a distinct synthetic value, so the unit's choice of factory and reader is the
 * only behaviour observed.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test, vi } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { trackerManagedClaudeUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedClaudeUsage';
import { trackerManagedCodexUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedCodexUsage';
import { trackerManagedGeminiUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiUsage';
import { trackerManagedUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedUsage';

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

function requireReader(
	read: ReturnType<typeof trackerManagedUsage>
): NonNullable<ReturnType<typeof trackerManagedUsage>> {
	if (!read) throw new Error('trackerManagedUsage returned no reader');
	return read;
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

beforeEach(() => {
	vi.clearAllMocks();
});

test('Each reader factory is called once with its roots', () => {
	trackerManagedUsage('/dir', 'prof', ['/r']);
	expect(vi.mocked(trackerManagedCodexUsage)).toHaveBeenCalledWith('/dir', 'prof', ['/r']);
	expect(vi.mocked(trackerManagedClaudeUsage)).toHaveBeenCalledWith(
		join(homedir(), '.claude', 'projects')
	);
	expect(vi.mocked(trackerManagedGeminiUsage)).toHaveBeenCalledWith();
	expect(vi.mocked(trackerManagedCodexUsage)).toHaveBeenCalledTimes(1);
	expect(vi.mocked(trackerManagedClaudeUsage)).toHaveBeenCalledTimes(1);
	expect(vi.mocked(trackerManagedGeminiUsage)).toHaveBeenCalledTimes(1);
	record('factories-configured', [
		{
			name: 'each reader factory receives its roots once',
			input: { directory: '/dir', profile: 'prof', transcriptRoots: ['/r'] },
			output: {
				codex: ['/dir', 'prof', ['/r']],
				claudeProjectsSuffix: join('.claude', 'projects'),
				geminiArgumentCount: 0
			}
		}
	]);
});

test('The run cli picks the matching reader', async () => {
	const read = requireReader(trackerManagedUsage('/dir', undefined, []));
	const signal = new AbortController().signal;
	const claudeRun = { cli: 'claude' } as never;
	const geminiRun = { cli: 'gemini' } as never;
	const codexRun = { cli: 'codex' } as never;
	await expect(read(claudeRun, signal)).resolves.toBe('claude-u');
	await expect(read(geminiRun, signal)).resolves.toBe('gemini-u');
	await expect(read(codexRun, signal)).resolves.toBe('codex-u');
	expect(readers.claude).toHaveBeenCalledWith(claudeRun, signal);
	expect(readers.gemini).toHaveBeenCalledWith(geminiRun, signal);
	expect(readers.codex).toHaveBeenCalledWith(codexRun, signal);
	record('dispatch-by-cli', [
		{ name: 'claude run uses the claude reader', input: { cli: 'claude' }, output: 'claude-u' },
		{ name: 'gemini run uses the gemini reader', input: { cli: 'gemini' }, output: 'gemini-u' },
		{ name: 'codex run uses the codex reader', input: { cli: 'codex' }, output: 'codex-u' }
	]);
});

test('Without a Codex reader, codex runs yield undefined', async () => {
	vi.mocked(trackerManagedCodexUsage).mockImplementationOnce(() => undefined);
	const read = requireReader(trackerManagedUsage('/dir', undefined, []));
	const signal = new AbortController().signal;
	const codexRun = { cli: 'codex' } as never;
	await expect(read(codexRun, signal)).resolves.toBeUndefined();
	expect(readers.claude).not.toHaveBeenCalled();
	expect(readers.gemini).not.toHaveBeenCalled();
	record('no-codex-reader', [
		{ name: 'codex run without a codex reader', input: { cli: 'codex' }, output: null }
	]);
});
