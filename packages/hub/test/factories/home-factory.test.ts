import { describe, expect, test } from 'vitest';
import {
	aggregateHomeOverview,
	deriveStatusChips,
	formatSummaryTiles,
	preserveEmptyOfflineStates,
	runHomeFactory,
	type HomeAggregateSources
} from '../../src/lib/factories/HomeFactory';
import type { DirectoryAgent } from '../../../reports/src/components/projects-sessions/hub-home/hubPersonalAgentsProjection';

const now = Date.parse('2026-12-20T12:00:00.000Z');

function makeAgent(
	id: string,
	area: 'work' | 'personal',
	tone: 'needs' | 'working' | 'quiet'
): DirectoryAgent {
	return {
		id,
		name: id,
		area,
		status: { tone, label: tone },
		activity: 'Active',
		followsLabel: ''
	};
}

function baseSources(): HomeAggregateSources {
	return {
		scope: 'both',
		now,
		asks: [
			{
				itemId: 'ask-1',
				agentId: 'cos',
				agentName: 'Chief of Staff',
				title: 'Approve release',
				question: 'Ship?',
				options: [
					{ label: 'Yes', effect: 'Ships', recommended: true },
					{ label: 'No', effect: 'Holds' }
				],
				since: '2026-12-20T11:55:00.000Z'
			}
		],
		replies: [{ id: 'r-1', title: 'Reply to Dad', area: 'personal', agentLabel: 'Dad' }],
		reminders: [
			{ id: 'rem-2', title: 'Later', area: 'work', at: '2026-12-20T15:00:00.000Z' },
			{ id: 'rem-1', title: 'Due', area: 'personal', at: '2026-12-20T11:00:00.000Z' }
		],
		agents: [makeAgent('cos', 'work', 'working'), makeAgent('dad', 'personal', 'quiet')],
		liveAgents: [{ id: 'cos', state: 'working', machine: 'mac', model: 'm1' }],
		running: [{ key: 'k1', project: 'Harness', title: 'Build HomeFactory', computer: 'mac' }],
		runningCount: 4,
		taskCount: 7,
		vaultPending: 2,
		quotaLeft: 64
	};
}

describe('HomeFactory pipeline', () => {
	test('reads counts, derives quiet chips, formats tiles, and preserves ready state without mutating input', () => {
		const input = { needsYou: 2, activeTasks: 3, reminders: 1, projects: 4, agents: 5 };
		const snapshot = JSON.stringify(input);
		const result = runHomeFactory(input, { quotaLeft: 72 });
		expect(result.state).toBe('ready');
		expect(result.overview.isEmpty).toBe(false);
		expect(result.overview.isOffline).toBe(false);
		expect(result.overview.primaryActionDestinations).toEqual([
			'/needs-you',
			'/tasks',
			'/reminders',
			'/projects',
			'/agents'
		]);
		expect(result.overview.statusChips.find((chip) => chip.id === 'quota')).toMatchObject({
			label: '72% quota remaining',
			tone: 'quiet'
		});
		expect(result.overview.tiles[0]).toMatchObject({
			id: 'needs-you',
			count: 2,
			tone: 'attention',
			breakpoints: ['desktop', 'tablet', 'phone']
		});
		expect(JSON.stringify(input)).toBe(snapshot);
	});

	test('preserves empty and offline states cleanly', () => {
		const empty = runHomeFactory({
			needsYou: 0,
			activeTasks: 0,
			reminders: 0,
			projects: 0,
			agents: 0
		});
		expect(empty.state).toBe('empty');
		expect(empty.overview.isEmpty).toBe(true);
		expect(empty.overview.tiles.find((tile) => tile.id === 'needs-you')?.tone).toBe('quiet');

		const offline = runHomeFactory('offline');
		expect(offline.state).toBe('offline');
		expect(offline.overview.isOffline).toBe(true);
		expect(offline.error?.code).toBe('OFFLINE');

		const counts = { needsYou: 1, activeTasks: 0, reminders: 0, projects: 1, agents: 1 };
		const chips = deriveStatusChips(counts, { quotaLeft: 12 });
		expect(chips.find((chip) => chip.id === 'quota')?.tone).toBe('attention');
		const tiles = formatSummaryTiles(counts, chips);
		expect(preserveEmptyOfflineStates(tiles, chips, { offline: true }).state).toBe('offline');
	});
});

test('HomeFactory aggregates sorted reminders, scope filtering, and separates running tasks from running agents', () => {
	const sources = baseSources();
	const before = JSON.stringify(sources);
	const both = aggregateHomeOverview(sources);
	expect(both).toMatchObject({
		state: 'ready',
		needs: 2,
		due: 1,
		runningCount: 4,
		runningAgentCount: 1,
		unavailableSources: []
	});
	expect(both.entries.map((entry) => entry.id)).toEqual(['rem-1', 'rem-2']);
	expect(both.tiles.find((tile) => tile.id === 'agents')).toMatchObject({
		number: 2,
		status: '4 running tasks'
	});
	expect(JSON.stringify(sources)).toBe(before);
	const personal = aggregateHomeOverview({ ...sources, scope: 'personal' });
	expect(personal.asks).toEqual([]);
	expect(personal.entries.map((entry) => entry.id)).toEqual(['rem-1']);
	expect(personal.tiles.find((tile) => tile.id === 'agents')).toMatchObject({
		number: 1,
		status: '0 running'
	});
});

test('HomeFactory keeps remaining tiles populated when one source is offline', () => {
	const partial = aggregateHomeOverview({
		...baseSources(),
		reminders: null,
		vaultPending: null
	});
	expect(partial.state).toBe('ready');
	expect(partial.unavailableSources).toEqual(['reminders', 'vault']);
	expect(partial.tiles.find((tile) => tile.id === 'tasks')?.number).toBe(7);
	expect(partial.tiles.find((tile) => tile.id === 'agents')?.number).toBe(2);
	expect(partial.tiles.find((tile) => tile.id === 'reminders')).toMatchObject({
		number: null,
		status: '0 due now'
	});
	expect(partial.tiles.find((tile) => tile.id === 'vault')).toMatchObject({
		number: null,
		status: 'waiting for approval'
	});

	const allDown = aggregateHomeOverview({
		...baseSources(),
		taskCount: null,
		reminders: null,
		agents: null,
		liveAgents: null,
		running: null,
		runningCount: null,
		vaultPending: null
	});
	expect(allDown.state).toBe('offline');
	expect(allDown.unavailableSources).toEqual(['tasks', 'reminders', 'agents', 'vault']);
});
