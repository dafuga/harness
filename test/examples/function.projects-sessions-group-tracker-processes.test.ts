import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { groupTrackerProcesses } from '../../src/utils/projects-sessions/groupTrackerProcesses';
import type { TrackerProcessRow } from '../../src/utils/projects-sessions/groupTrackerProcesses.types';

const unitId = 'function.projects-sessions-group-tracker-processes';
const symbol = 'groupTrackerProcesses';

function row(
	pid: number,
	ppid: number,
	name: string,
	usage = { rss: 1024, cpu: 1 }
): TrackerProcessRow {
	return { pid, ppid, rss: usage.rss, cpu: usage.cpu, name };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('session-subtree', () => {
	const rows = [
		row(10, 1, 'zsh'),
		row(11, 10, 'claude', { rss: 2048, cpu: 1.25 }),
		row(12, 11, 'node', { rss: 1024, cpu: 2.1 }),
		row(13, 12, 'git', { rss: 512, cpu: 0 })
	];
	const panes = new Map([[10, 'work']]);
	const output = groupTrackerProcesses(rows, new Map(), panes);
	expect(output).toEqual([
		{ kind: 'claude', pid: 11, label: 'claude in tmux:work', procs: 3, cpu: 3.4, rss_mb: 4 }
	]);
	record('session-subtree', [
		{ name: 'claude session totals its subtree', input: { rows, panes }, output }
	]);
});

test('nested-covered', () => {
	const rows = [row(1, 0, 'codex'), row(2, 1, 'claude'), row(3, 2, 'node')];
	const argsByPid = new Map([[3, 'node /x/vitest.mjs run']]);
	const output = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(output).toHaveLength(1);
	expect(output[0]).toMatchObject({ kind: 'codex', pid: 1, label: 'codex pid 1', procs: 3 });
	record('nested-covered', [
		{ name: 'nested agents and runners are not listed', input: { rows, argsByPid }, output }
	]);
});

test('standalone-runner', () => {
	const rows = [row(5, 1, 'node'), row(6, 5, 'node')];
	const argsByPid = new Map([
		[5, 'node /x/node_modules/.bin/vitest run'],
		[6, 'node /x/vitest.mjs']
	]);
	const output = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(output).toEqual([
		{ kind: 'test-runner', pid: 5, label: 'test-runner pid 5', procs: 2, cpu: 2, rss_mb: 2 }
	]);
	record('standalone-runner', [
		{ name: 'runner outside sessions is one group', input: { rows, argsByPid }, output }
	]);
});

test('browser', () => {
	const rows = [row(7, 1, 'chrome-headless-shell'), row(8, 1, 'Google Chrome')];
	const argsByPid = new Map([
		[7, '/fake/ms-playwright/chromium/chrome-headless-shell'],
		[8, '/Applications/Google Chrome']
	]);
	const output = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(output.map(({ kind, pid }) => ({ kind, pid }))).toEqual([{ kind: 'browser', pid: 7 }]);
	record('browser', [
		{ name: 'only playwright browsers are grouped', input: { rows, argsByPid }, output }
	]);
});

test('versioned-claude', () => {
	const rows = [row(9, 1, '2.1.0')];
	const argsByPid = new Map([[9, '/fake/claude/versions/2.1.0 --flag fake-arg']]);
	const output = groupTrackerProcesses(rows, argsByPid, new Map());
	expect(output).toEqual([
		{ kind: 'claude', pid: 9, label: 'claude pid 9', procs: 1, cpu: 1, rss_mb: 1 }
	]);
	expect(JSON.stringify(output)).not.toContain('fake-arg');
	record('versioned-claude', [
		{ name: 'version-named binary counts as claude', input: { rows, argsByPid }, output }
	]);
});

test('cycle-and-label', () => {
	const rows = [row(1, 2, 'zsh'), row(2, 1, 'zsh'), row(3, 2, 'claude')];
	const panes = new Map([[1, 'p'.repeat(200)]]);
	const output = groupTrackerProcesses(rows, new Map(), panes);
	expect(output).toHaveLength(1);
	expect(output[0].label).toHaveLength(120);
	expect(output[0].label.startsWith('claude in tmux:ppp')).toBe(true);
	const none = groupTrackerProcesses([row(1, 0, 'zsh')], new Map(), new Map());
	expect(none).toEqual([]);
	record('cycle-and-label', [
		{ name: 'parent cycle terminates and label is cut', input: { rows, panes }, output },
		{ name: 'no agent kind returns empty', input: { rows: [row(1, 0, 'zsh')] }, output: none }
	]);
});
