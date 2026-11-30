import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	buildHomeBoard,
	compareHomeBoardCards,
	homeBoardColumn,
	type HomeBoardWork
} from '../../packages/reports/src/lib/projects-sessions/hub-home/homeBoardCards';
import type { HomeWorkRow } from '../../packages/reports/src/lib/projects-sessions/hub-home/homeLive.types';
import type { IncludedTrackerItem } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

function row(
	key: string,
	state: HomeWorkRow['state'],
	status: HomeWorkRow['status'] = 'open',
	launchHold?: HomeWorkRow['launchHold']
): HomeWorkRow {
	return {
		key,
		itemId: key,
		title: key,
		state,
		outcome: null,
		status,
		stage: null,
		now: null,
		...(launchHold && { launchHold }),
		owner: null,
		computer: null,
		model: null,
		startedAt: null,
		updatedAt: '2026-01-01T00:00:00.000Z'
	};
}

function item(
	id: string,
	updated_at = '2026-01-01T00:00:00.000Z',
	priority = 'normal'
): IncludedTrackerItem {
	return {
		id,
		title: id,
		status: 'open',
		priority,
		updated_at,
		agent: 'Agent',
		project: 'Project',
		notes_log: []
	};
}

function work(
	id: string,
	priority = 'normal',
	updated_at = '2026-01-01T00:00:00.000Z'
): HomeBoardWork {
	return { item: item(id, updated_at, priority), row: row(id, 'queued') };
}

function record(
	state: string,
	symbol: string,
	example: { name: string; input: unknown; output: unknown }
) {
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-board-cards',
			symbol,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[example]
	);
}

test('Classifies running blocked and held work', () => {
	const rows = [
		row('done', 'finished', 'done'),
		row('running', 'running'),
		row('offline', 'offline'),
		row('blocked', 'blocked'),
		row('held', 'blocked', 'open', { until: null })
	];
	const columns = rows.map((entry) => homeBoardColumn(entry));
	expect(columns).toEqual(['done', 'progress', 'blocked', 'blocked', 'todo']);
	const works = rows.map((entry) => ({ item: item(entry.key), row: entry }));
	const board = buildHomeBoard(works, Date.parse('2026-01-03T00:00:00.000Z'));
	record('classifies-running-blocked-and-held-work', 'buildHomeBoard', {
		name: 'work rows form board cards',
		input: { works, now: Date.parse('2026-01-03T00:00:00.000Z') },
		output: board
	});
	record('classifies-running-blocked-and-held-work', 'homeBoardColumn', {
		name: 'each row is classified by the exported function',
		input: { rows },
		output: columns
	});
});

test('Ranks urgency and uses stable time and key tie breakers', () => {
	const ranked = (key: string, priority: 'urgent' | 'normal' | 'low', updatedAt: string) => ({
		column: 'todo',
		priority,
		row: { ...row(key, 'queued'), updatedAt }
	});
	const urgentVsLow = compareHomeBoardCards(
		ranked('a', 'urgent', '2026-01-01'),
		ranked('b', 'low', '2026-01-02')
	);
	const newerFirst = compareHomeBoardCards(
		ranked('a', 'normal', '2026-01-02'),
		ranked('b', 'normal', '2026-01-01')
	);
	const keyOrder = compareHomeBoardCards(
		ranked('a', 'normal', '2026-01-01'),
		ranked('b', 'normal', '2026-01-01')
	);
	expect(urgentVsLow).toBeLessThan(0);
	expect(newerFirst).toBeLessThan(0);
	expect(keyOrder).toBeLessThan(0);
	const state = 'ranks-urgency-and-uses-stable-time-and-key-tie-breakers';
	const works = [work('a', 'urgent'), work('b', 'low')];
	const board = buildHomeBoard(works, Date.parse('2026-01-03T00:00:00.000Z'));
	record(state, 'buildHomeBoard', {
		name: 'urgent work ranks ahead of low priority',
		input: { works, now: Date.parse('2026-01-03T00:00:00.000Z') },
		output: board
	});
	record(state, 'compareHomeBoardCards', {
		name: 'three comparator tie-break scenarios',
		input: {
			urgent: ranked('a', 'urgent', '2026-01-01'),
			low: ranked('b', 'low', '2026-01-02'),
			earlier: ranked('b', 'normal', '2026-01-01'),
			sameTimeKey: ranked('a', 'normal', '2026-01-01')
		},
		output: [urgentVsLow, newerFirst, keyOrder]
	});
});

test('Caps visible cards without losing totals', () => {
	const works = Array.from({ length: 16 }, (_, index) =>
		work(`work-${String(index).padStart(2, '0')}`, index === 15 ? 'urgent' : 'normal')
	);
	const board = buildHomeBoard(works, Date.parse('2026-01-03T00:00:00.000Z'));
	expect(board.cards).toHaveLength(15);
	expect(board.counts).toEqual([
		{ project: 'Project', area: 'work', todo: 16, progress: 0, blocked: 0, done: 0 }
	]);
	expect(board.cards[0]?.row.key).toBe('work-15');
	record('caps-visible-cards-without-losing-totals', 'buildHomeBoard', {
		name: 'sixteen rows retain total and highest priority',
		input: { works, now: Date.parse('2026-01-03T00:00:00.000Z') },
		output: board
	});
});

test('Keeps only recent finished work', () => {
	const now = Date.parse('2026-01-10T00:00:00.000Z');
	const recent = work('recent', 'normal', '2026-01-08T00:00:00.000Z');
	recent.item.status = 'done';
	recent.row.status = 'done';
	recent.row.state = 'finished';
	recent.item.notes_log = [{ at: '2026-01-08T01:00:00.000Z', text: 'finished note' }];
	const old = work('old', 'urgent', '2026-01-02T00:00:00.000Z');
	old.item.status = 'done';
	old.row.status = 'done';
	old.row.state = 'finished';
	old.item.notes_log = [{ at: '2026-01-02T01:00:00.000Z', text: 'old note' }];
	const board = buildHomeBoard([recent, old], now);
	expect(board.cards.map((card) => card.row.key)).toEqual(['recent']);
	expect(board.counts).toEqual([
		{ project: 'Project', area: 'work', todo: 0, progress: 0, blocked: 0, done: 1 }
	]);
	expect(board.cards[0]).not.toHaveProperty('notes');
	record('keeps-only-recent-finished-work', 'buildHomeBoard', {
		name: 'two day done work remains; eight day work expires without notes',
		input: { works: [recent, old], now },
		output: board
	});
});
