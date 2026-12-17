import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	DEFAULT_NUC_OFFLINE_MODEL,
	FALLBACK_NUC_OFFLINE_MODEL
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy';
import {
	createTrackerCliDeps,
	executeNucOfflineTick,
	parseLiveRunState,
	parseTrackerItems
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflineRunner';
import type {
	NucOfflineRunnerDeps,
	RawTrackerItem,
	RawTrackerRun,
	RawTrackerStatus
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflineRunner.types';

const nowMs = Date.parse('2026-12-17T17:00:00.000Z');

function makeStatus(connected: boolean, activeRuns = 0): RawTrackerStatus {
	return {
		node: 'dcnuc3',
		role: 'spoke',
		db_id: 'db-live',
		sync: {
			connected,
			lastPullOk: new Date(connected ? nowMs - 5_000 : nowMs - 600_000).toISOString()
		},
		machines: [
			{ node: 'daniel-primary-mbp', status: connected ? 'ok' : 'offline', age_s: connected ? 5 : 600 },
			{ node: 'harbor-mbp-2', status: 'offline', age_s: 3600 },
			{
				node: 'dcnuc3',
				status: 'ok',
				cores: 8,
				load: [1.5, 1.2, 1.0],
				utilization: { actual: { cpu: 15, ram: 20 }, target: { cpu: 80, ram: 75 } }
			}
		],
		autolaunch: { computers: [{ computer: 'dcnuc3', active_runs: activeRuns }] }
	};
}

function makeItems(): RawTrackerItem[] {
	return [
		{ id: 'h-ready', title: 'Harness ready task', status: 'open', agent: 'harness', project: 'harness' },
		{ id: 'r-ready', title: 'RNG ready task', status: 'open', agent: 'rng', project: 'rng-poker' },
		{ id: 'h-never', title: 'Harness never', status: 'open', agent: 'harness', schedule_off: true },
		{
			id: 'h-future',
			title: 'Harness snoozed',
			status: 'open',
			agent: 'harness',
			remind_at: '2026-12-18T10:00:00.000Z'
		},
		{ id: 'h-ignored', title: 'Harness ignored', status: 'ignored', agent: 'harness' },
		{ id: 'h-claimed', title: 'Harness running', status: 'open', agent: 'harness' },
		{ id: 'bf-nope', title: 'BF task', status: 'open', agent: 'buildflexity', project: 'buildflexity' }
	];
}

test('executeNucOfflineTick filters local DB items, places on dcnuc3, launches up to max 2, and logs JSONL', () => {
	const placed: string[] = [];
	const launched: string[] = [];
	const logs: string[] = [];
	const runs: RawTrackerRun[] = [
		{ id: 101, item_id: 'h-claimed', state: 'running', ended_at: null, node: 'dcnuc3' }
	];
	const deps: NucOfflineRunnerDeps = {
		readStatus: () => makeStatus(false, 1),
		readAutolaunch: () => ({ quota_holds: { gemini: null, codex: null } }),
		readItems: () => makeItems(),
		readRuns: () => runs,
		updateItem: (id, computer, model) => placed.push(`${id}:${computer}:${model}`),
		launchItem: (id) => launched.push(id),
		appendLog: (line) => logs.push(line),
		now: () => nowMs
	};

	const result = executeNucOfflineTick(deps, {
		enabled: true,
		dryRun: false,
		enableFlagPath: '/tmp/enabled',
		logPath: '/tmp/decisions.jsonl'
	});

	expect(result.decision.active).toBe(true);
	expect(result.decision.availableSlots).toBe(1);
	expect(result.decision.eligible.map((i) => i.id)).toEqual(['h-ready']);
	expect(placed).toEqual([`h-ready:dcnuc3:${DEFAULT_NUC_OFFLINE_MODEL}`]);
	expect(launched).toEqual(['h-ready']);
	expect(logs).toHaveLength(1);
	expect(JSON.parse(logs[0]).actions).toHaveLength(1);
});

test('executeNucOfflineTick stops placing when hub returns and leaves running items untouched', () => {
	const placed: string[] = [];
	const launched: string[] = [];
	const logs: string[] = [];
	const runs: RawTrackerRun[] = [
		{ id: 101, item_id: 'h-claimed', state: 'running', ended_at: null, node: 'dcnuc3' }
	];
	const deps: NucOfflineRunnerDeps = {
		readStatus: () => makeStatus(true, 1),
		readAutolaunch: () => ({ quota_holds: { gemini: null, codex: null } }),
		readItems: () => makeItems(),
		readRuns: () => runs,
		updateItem: (id) => placed.push(id),
		launchItem: (id) => launched.push(id),
		appendLog: (line) => logs.push(line),
		now: () => nowMs
	};

	const result = executeNucOfflineTick(deps, {
		enabled: true,
		dryRun: false,
		enableFlagPath: '/tmp/enabled',
		logPath: '/tmp/decisions.jsonl'
	});

	expect(result.decision.active).toBe(false);
	expect(result.decision.reason).toBe('primary-hub-connected');
	expect(placed).toEqual([]);
	expect(launched).toEqual([]);
	expect(runs).toHaveLength(1);
	expect(logs).toHaveLength(1);
});

test('executeNucOfflineTick falls back to Astra 6.3 on Gemini quota hold and respects dryRun', () => {
	const placed: string[] = [];
	const launched: string[] = [];
	const deps: NucOfflineRunnerDeps = {
		readStatus: () => makeStatus(false, 0),
		readAutolaunch: () => ({ quota_holds: { gemini: '2026-12-17T18:00:00Z', codex: null } }),
		readItems: () => makeItems(),
		readRuns: () => [],
		updateItem: (id, computer, model) => placed.push(`${id}:${computer}:${model}`),
		launchItem: (id) => launched.push(id),
		appendLog: () => undefined,
		now: () => nowMs
	};

	const dry = executeNucOfflineTick(deps, {
		enabled: true,
		dryRun: true,
		enableFlagPath: '/tmp/enabled',
		logPath: '/tmp/decisions.jsonl'
	});
	expect(dry.selectedModel).toBe(FALLBACK_NUC_OFFLINE_MODEL);
	expect(dry.decision.eligible.map((i) => i.id)).toEqual(['h-ready', 'r-ready']);
	expect(placed).toEqual([]);
	expect(launched).toEqual([]);
});

test('parseLiveRunState and createTrackerCliDeps log writer handle real filesystem append', () => {
	const live = parseLiveRunState(
		[
			{ id: 1, item_id: 'a', state: 'running', ended_at: null, node: 'dcnuc3' },
			{ id: 2, item_id: 'b', state: 'done', ended_at: nowMs - 1000, node: 'dcnuc3' },
			{ id: 3, item_id: 'c', state: 'running', ended_at: null, node: 'daniel-primary-mbp' }
		],
		'dcnuc3'
	);
	expect([...live.liveRunItemIds]).toEqual(['a', 'c']);
	expect(live.activeRunsOnNode).toBe(1);
	const parsed = parseTrackerItems(makeItems(), live.liveRunItemIds, nowMs);
	expect(parsed.find((i) => i.id === 'h-never')?.neverAutoLaunch).toBe(true);
	expect(parsed.find((i) => i.id === 'h-future')?.held).toBe(true);

	const dir = mkdtempSync(join(tmpdir(), 'nuc-offline-log-'));
	try {
		const logPath = join(dir, 'nested', 'decisions.jsonl');
		createTrackerCliDeps(logPath).appendLog('{"ok":true}');
		expect(readFileSync(logPath, 'utf8')).toBe('{"ok":true}\n');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
