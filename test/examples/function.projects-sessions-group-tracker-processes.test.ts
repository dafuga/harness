import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { groupTrackerProcesses } from '../../src/utils/projects-sessions/groupTrackerProcesses';

const unitId = 'function.projects-sessions-group-tracker-processes';
const symbol = 'groupTrackerProcesses';

function row(pid: number, ppid: number, name: string, usage: { rss?: number; cpu?: number } = {}) {
	return { pid, ppid, rss: usage.rss ?? 1024, cpu: usage.cpu ?? 1, name };
}

test('session subtree totals everything under an agent session', () => {
	const rows = [
		row(10, 1, 'zsh'),
		row(11, 10, 'claude', { rss: 2048, cpu: 1.25 }),
		row(12, 11, 'node', { cpu: 2.1 }),
		row(13, 12, 'git', { rss: 512, cpu: 0 })
	];
	const panes = new Map([[10, 'work']]);
	const result = groupTrackerProcesses(rows, new Map(), panes);
	expect(result).toEqual([
		{ kind: 'claude', pid: 11, label: 'claude in tmux:work', procs: 3, cpu: 3.4, rss_mb: 4 }
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'session-subtree',
			evidence: 'examples-cases',
			file: 'session-subtree.json'
		},
		[
			{
				name: 'claude session totals its descendants and takes the tmux pane label',
				input: { rows, argsByPid: {}, panes: { 10: 'work' } },
				output: result
			}
		]
	);
});

test('nested agents and runners inside a session are not listed separately', () => {
	const rows = [row(1, 0, 'codex'), row(2, 1, 'claude'), row(3, 2, 'node')];
	const argsByPid = new Map([[3, 'node /x/vitest.mjs run']]);
	const result = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(result).toHaveLength(1);
	expect(result[0]).toMatchObject({ kind: 'codex', pid: 1, label: 'codex pid 1', procs: 3 });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'nested-covered',
			evidence: 'examples-cases',
			file: 'nested-covered.json'
		},
		[
			{
				name: 'codex session covers nested claude and test runner processes',
				input: { rows, argsByPid: { 3: 'node /x/vitest.mjs run' }, panes: {} },
				output: result
			}
		]
	);
});

test('a test runner outside sessions is its own group, once', () => {
	const rows = [row(5, 1, 'node'), row(6, 5, 'node')];
	const argsByPid = new Map([
		[5, 'node /x/node_modules/.bin/vitest run'],
		[6, 'node /x/vitest.mjs']
	]);
	const result = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(result).toEqual([
		{ kind: 'test-runner', pid: 5, label: 'test-runner pid 5', procs: 2, cpu: 2, rss_mb: 2 }
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'standalone-runner',
			evidence: 'examples-cases',
			file: 'standalone-runner.json'
		},
		[
			{
				name: 'nested vitest worker is folded into its parent runner group',
				input: {
					rows,
					argsByPid: {
						5: 'node /x/node_modules/.bin/vitest run',
						6: 'node /x/vitest.mjs'
					},
					panes: {}
				},
				output: result
			}
		]
	);
});

test('only Playwright browsers are grouped', () => {
	const rows = [row(7, 1, 'chrome-headless-shell'), row(8, 1, 'Google Chrome')];
	const argsByPid = new Map([
		[7, '/fake/ms-playwright/chromium/chrome-headless-shell'],
		[8, '/Applications/Google Chrome']
	]);
	const result = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(result.map(({ kind, pid }) => ({ kind, pid }))).toEqual([{ kind: 'browser', pid: 7 }]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'browser',
			evidence: 'examples-cases',
			file: 'browser.json'
		},
		[
			{
				name: 'playwright browser is grouped and a user browser is ignored',
				input: {
					rows,
					argsByPid: {
						7: '/fake/ms-playwright/chromium/chrome-headless-shell',
						8: '/Applications/Google Chrome'
					},
					panes: {}
				},
				output: result
			}
		]
	);
});

test('a version-named native binary counts as Claude without leaking its command line', () => {
	const rows = [row(9, 1, '2.1.0')];
	const argsByPid = new Map([[9, '/fake/claude/versions/2.1.0 --flag fake-arg']]);
	const result = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(result).toEqual([
		{ kind: 'claude', pid: 9, label: 'claude pid 9', procs: 1, cpu: 1, rss_mb: 1 }
	]);
	expect(JSON.stringify(result)).not.toContain('fake-arg');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'versioned-claude',
			evidence: 'examples-cases',
			file: 'versioned-claude.json'
		},
		[
			{
				name: 'versioned native binary is grouped as claude without its arguments',
				input: { rows, argsByPid: { 9: '/fake/claude/versions/2.1.0 --flag fake-arg' }, panes: {} },
				output: result
			}
		]
	);
});

test('parent cycles terminate and long labels are cut to 120 characters', () => {
	const rows = [row(1, 2, 'zsh'), row(2, 1, 'zsh'), row(3, 2, 'claude')];
	const panes = new Map([[1, 'p'.repeat(200)]]);
	const result = groupTrackerProcesses(rows, new Map(), panes);
	expect(result).toHaveLength(1);
	expect(result[0].label).toHaveLength(120);
	expect(result[0].label.startsWith('claude in tmux:ppp')).toBe(true);
	const noAgentRows = [row(1, 2, 'zsh'), row(2, 1, 'zsh')];
	const noAgentResult = groupTrackerProcesses(noAgentRows, new Map(), new Map());
	expect(noAgentResult).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'cycle-and-label',
			evidence: 'examples-cases',
			file: 'cycle-and-label.json'
		},
		[
			{
				name: 'cyclic parents terminate and the tmux label is cut to 120 characters',
				input: { rows, argsByPid: {}, panes: { 1: 'p'.repeat(200) } },
				output: result
			},
			{
				name: 'rows without an agent kind produce no groups',
				input: { rows: noAgentRows, argsByPid: {}, panes: {} },
				output: noAgentResult
			}
		]
	);
});
