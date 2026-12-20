import { expect, test } from 'vitest';
import {
	aggregatePageSpeedHistory,
	evaluatePageBudgets
} from '../../src/lib/projects-sessions/hub-home/pageSpeedProjection';
import type { PageSpeedHistoryRow } from '../../src/lib/projects-sessions/hub-home/pageSpeedProjection.types';

const SHA_A = 'a'.repeat(40);

function makeRow(overrides: Partial<PageSpeedHistoryRow> = {}): PageSpeedHistoryRow {
	return {
		version: 1,
		runId: 'run-1',
		commit: SHA_A,
		pageId: 'ProjectsPage',
		device: 'desktop',
		width: 1440,
		height: 900,
		recordedAt: '2026-12-20T12:00:00Z',
		ttfbMs: 120,
		fcpMs: 600,
		lcpMs: 1400,
		interactionMs: 45,
		calls: [{ kind: 'factory', name: 'ProjectsFactory.list', durationMs: 80 }],
		transferBytes: 240_000,
		decodedBytes: 620_000,
		requestCount: 18,
		...overrides
	};
}

test('evaluatePageBudgets flags exceeded metrics and ignores exact boundaries or missing values', () => {
	const rows = aggregatePageSpeedHistory([
		makeRow({
			transferBytes: 400_000,
			decodedBytes: 500_000,
			requestCount: 30,
			ttfbMs: 250,
			fcpMs: 1000,
			lcpMs: 2600,
			interactionMs: 180,
			calls: [
				{ kind: 'factory', name: 'SlowFactory.run', durationMs: 220 },
				{ kind: 'api', name: 'https://leaky.example/secret', durationMs: 300 }
			]
		})
	]).get('ProjectsPage')!;
	const warnings = evaluatePageBudgets({
		sizeKB: 400,
		budgetKB: 350,
		bundleBytes: 300_000,
		current: rows.current,
		budgets: {
			transferBytes: 350_000,
			decodedBytes: 500_000,
			bundleBytes: 250_000,
			requestCount: 25,
			ttfbMs: 200,
			fcpMs: 1000,
			lcpMs: 2500,
			interactionMs: 200,
			callMs: 150
		}
	});
	expect(warnings.map((w) => w.metric)).toEqual([
		'sizeKB',
		'bundleBytes',
		'transferBytes',
		'requestCount',
		'lcpMs',
		'ttfbMs',
		'callMs',
		'callMs'
	]);
	const callWarnings = warnings.filter((w) => w.metric === 'callMs');
	expect(callWarnings[0].operation).toBe('SlowFactory.run');
	expect(callWarnings[1].operation).toBeUndefined();
});

test('evaluatePageBudgets flags renderMs and falls back to legacy loadSeconds only without current', () => {
	const renderWarnings = evaluatePageBudgets({
		budgets: { renderMs: 50 },
		current: [
			{
				device: 'desktop',
				width: 1440,
				height: 900,
				commit: SHA_A,
				recordedAt: '2026-12-20T12:00:00Z',
				samples: 1,
				loadMs: null,
				renderMs: 75,
				ttfbMs: null,
				fcpMs: null,
				lcpMs: null,
				interactionMs: null,
				transferBytes: null,
				decodedBytes: null,
				requestCount: null,
				calls: []
			}
		]
	});
	expect(renderWarnings).toEqual([
		{
			metric: 'renderMs',
			device: 'desktop',
			measured: 75,
			limit: 50,
			reason: 'exceeded',
			unit: 'ms',
			label: 'Render time'
		}
	]);
	const legacy = evaluatePageBudgets({
		loadSeconds: { Mac: 1.5, Web: 2.5 },
		budgets: { loadMs: 2000 }
	});
	expect(legacy).toEqual([
		{
			metric: 'loadMs',
			device: 'Web',
			measured: 2500,
			limit: 2000,
			reason: 'exceeded',
			unit: 'ms',
			label: 'Load time'
		}
	]);
	expect(evaluatePageBudgets(undefined)).toEqual([]);
});

test('evaluatePageBudgets ignores zero, negative or fractional requestCount budgets', () => {
	const rows = aggregatePageSpeedHistory([
		makeRow({ transferBytes: 100, requestCount: 2, lcpMs: 500 })
	]).get('ProjectsPage')!;
	const warnings = evaluatePageBudgets({
		sizeKB: 10,
		budgetKB: 0,
		current: rows.current,
		budgets: { transferBytes: 0, requestCount: 1.5, lcpMs: -1 }
	});
	expect(warnings).toEqual([]);
});
