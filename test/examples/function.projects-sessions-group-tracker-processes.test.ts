import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	classifyTrackerProcess,
	groupTrackerProcesses,
	parseTrackerProcesses
} from '../../src/utils/projects-sessions/groupTrackerProcesses';
import type { TrackerProcessRow } from '../../src/utils/projects-sessions/groupTrackerProcesses.types';

test('Groups a session subtree and a standalone test runner', () => {
	const rows: TrackerProcessRow[] = [
		{ pid: 100, ppid: 1, rss: 2048, cpu: 1.5, name: 'claude' },
		{ pid: 101, ppid: 100, rss: 1024, cpu: 0.5, name: 'node' },
		{ pid: 300, ppid: 1, rss: 4096, cpu: 3.2, name: 'node' }
	];
	const argsByPid = new Map([
		[101, 'node vitest run'],
		[300, 'node /repo/node_modules/.bin/vitest run']
	]);
	const panes = new Map([[100, 'main']]);
	const groups = groupTrackerProcesses(rows, argsByPid, panes);
	expect(groups).toEqual([
		{ kind: 'claude', pid: 100, label: 'claude in tmux:main', procs: 2, cpu: 2, rss_mb: 3 },
		{ kind: 'test-runner', pid: 300, label: 'test-runner pid 300', procs: 1, cpu: 3.2, rss_mb: 4 }
	]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-group-tracker-processes',
			symbol: 'groupTrackerProcesses',
			state: 'groups-a-session-subtree-and-a-standalone-test-runner',
			evidence: 'examples-cases',
			file: 'groups-a-session-subtree-and-a-standalone-test-runner.json'
		},
		[
			{
				name: 'session subtree and standalone runner',
				input: { rows, argsByPid: [...argsByPid], panes: [...panes] },
				output: groups
			}
		]
	);
});

test('Parses ps rows with spaced paths and comma decimals', () => {
	const text =
		'PID PPID RSS CPU COMM\n  100     1  2048  1.5 /usr/local/bin/claude\n  200     1   512  0,5 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n';
	const rows = parseTrackerProcesses(text);
	expect(rows).toEqual([
		{ pid: 100, ppid: 1, rss: 2048, cpu: 1.5, name: 'claude' },
		{ pid: 200, ppid: 1, rss: 512, cpu: 0.5, name: 'Google Chrome' }
	]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-group-tracker-processes',
			symbol: 'parseTrackerProcesses',
			state: 'parses-ps-rows-with-spaced-paths-and-comma-decimals',
			evidence: 'examples-cases',
			file: 'parses-ps-rows-with-spaced-paths-and-comma-decimals.json'
		},
		[{ name: 'header and blank lines are skipped', input: { text }, output: rows }]
	);
});

test('Classifies only agent-related processes', () => {
	const inputs = [
		{ name: 'Codex' },
		{ name: '2.1.3', args: '/Users/x/.local/share/claude/versions/2.1.3 --resume' },
		{ name: 'chromium', args: '--user-data-dir=/tmp/ms-playwright/x' },
		{ name: 'chromium', args: '' },
		{ name: 'node', args: 'node server.js' }
	];
	const results = inputs.map(({ name, args }) => classifyTrackerProcess(name, args));
	expect(results.slice(0, 3)).toEqual(['codex', 'claude', 'browser']);
	expect(results.slice(3)).toEqual([undefined, undefined]);
	const classificationCases = inputs.map((input, index) => ({
		name: `classifies ${input.name} with supplied command`,
		input,
		output: results[index] ?? { present: false }
	}));
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-group-tracker-processes',
			symbol: 'classifyTrackerProcess',
			state: 'classifies-only-agent-related-processes',
			evidence: 'examples-cases',
			file: 'classifies-only-agent-related-processes.json'
		},
		classificationCases
	);

	const rows: TrackerProcessRow[] = [];
	const groups = groupTrackerProcesses(rows, new Map(), new Map());
	expect(groups).toEqual([]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-group-tracker-processes',
			symbol: 'groupTrackerProcesses',
			state: 'classifies-only-agent-related-processes',
			evidence: 'examples-cases',
			file: 'classifies-only-agent-related-processes.json'
		},
		[
			{
				name: 'empty process table has no groups',
				input: { rows, argsByPid: [], panes: [] },
				output: groups
			}
		]
	);
});
