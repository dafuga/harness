import { expect, test } from 'vitest';
import {
	aggregateHomeOverview,
	type HomeAggregateSources
} from '../../../reports/src/lib/projects-sessions/hub-home/HomeFactory';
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
		status: 'Unavailable'
	});
	expect(partial.tiles.find((tile) => tile.id === 'vault')).toMatchObject({
		number: null,
		status: 'Unavailable'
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

test('HomeFactory tells an empty Home from an offline one and marks low quota', () => {
	const nothing = {
		...baseSources(),
		asks: [],
		replies: [],
		reminders: [],
		agents: [],
		liveAgents: [],
		running: [],
		runningCount: 0,
		taskCount: 0,
		vaultPending: 0,
		quotaLeft: 12
	};
	const empty = aggregateHomeOverview(nothing);
	expect(empty.state).toBe('empty');
	expect(empty.statusChips.find((chip) => chip.id === 'quota')?.tone).toBe('attention');
	expect(aggregateHomeOverview({ ...nothing, connection: 'offline' }).state).toBe('offline');
});
