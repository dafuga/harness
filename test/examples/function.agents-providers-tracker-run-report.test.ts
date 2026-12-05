import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { TaskApiCost } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { trackerRunReport } from '../../src/utils/agents-providers/trackerRunReport';
import type { TrackerRunRow } from '../../src/utils/agents-providers/trackerRunReport.types';

const example = {
	unitId: 'function.agents-providers-tracker-run-report',
	symbol: 'trackerRunReport'
};

type Amount = number | null;
type Cases = Parameters<typeof recordExampleCases>[1];

function row(id: number, overrides: Partial<TrackerRunRow> = {}): TrackerRunRow {
	return {
		node: 'n',
		id,
		item_id: 'i' + id,
		state: 'finished',
		outcome: 'done',
		cli: 'claude',
		model: 'm',
		rung: 'haiku',
		kind: 'docs',
		...overrides
	};
}

function quote(usd: Amount, minimumUsd: Amount = usd, maximumUsd: Amount = usd): TaskApiCost {
	return { usd, minimumUsd, maximumUsd } as TaskApiCost;
}

function costsById(quotes: Record<number, TaskApiCost>) {
	return vi.fn((item: TrackerRunRow) => quotes[item.id]);
}

function starGroup(result: ReturnType<typeof trackerRunReport>, rung = 'haiku') {
	const group = result.find((item) => item.rung === rung && item.kind === '*');
	if (!group) throw new Error(`missing all-kinds group for ${rung}`);
	return group;
}

function record(state: string, cases: Cases) {
	recordExampleCases(
		{ ...example, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('unfinished-ignored: only finished rows are reported', () => {
	const costFor = vi.fn(() => quote(1));
	const rows = [row(1, { state: 'running' }), row(2, { state: 'queued' })];
	const result = trackerRunReport(rows, costFor);
	expect(result).toEqual([]);
	expect(costFor).not.toHaveBeenCalled();
	record('unfinished-ignored', [
		{ name: 'running and queued rows are skipped', input: rows, output: result }
	]);
});

test('grouping-order: runs count per kind and all-kinds, rung-sorted with star first', () => {
	const costFor = vi.fn(() => quote(1));
	const rows = [
		row(1, { rung: 'sonnet', kind: 'test' }),
		row(2, { rung: 'haiku', kind: 'triage' }),
		row(3, { rung: 'haiku', kind: 'docs' }),
		row(4, { rung: 'haiku', kind: null })
	];
	const result = trackerRunReport(rows, costFor);
	expect(result.map((group) => [group.rung, group.kind])).toEqual([
		['haiku', '*'],
		['haiku', '?'],
		['haiku', 'docs'],
		['haiku', 'triage'],
		['sonnet', '*'],
		['sonnet', 'test']
	]);
	expect(starGroup(result).runs).toBe(3);
	record('grouping-order', [
		{
			name: 'kinds and all-kinds group sort by rung with star first',
			input: rows,
			output: result.map((group) => [group.rung, group.kind, group.runs])
		}
	]);
});

test('outcomes-success-rate: outcomes bucket and rate uses decided runs only', () => {
	const costFor = vi.fn(() => quote(1));
	const outcomes = [
		'done',
		'failed',
		'rejected',
		'timed_out',
		'blocked',
		'abandoned',
		null
	] as const;
	const rows = outcomes.map((outcome, index) => row(index + 1, { outcome }));
	const star = starGroup(trackerRunReport(rows, costFor));
	expect(star).toMatchObject({
		runs: 7,
		done: 1,
		failed: 3,
		blocked: 1,
		other: 2,
		success_rate: 0.25
	});
	const blockedRows = [row(8, { outcome: 'blocked' })];
	const blockedStar = starGroup(trackerRunReport(blockedRows, costFor));
	expect(blockedStar.success_rate).toBeNull();
	record('outcomes-success-rate', [
		{ name: 'mixed outcomes bucket and rate counts decided runs', input: rows, output: star },
		{ name: 'blocked-only group has no success rate', input: blockedRows, output: blockedStar }
	]);
});

test('exact-costs: averages use priced runs only', () => {
	const rows = [row(1), row(2), row(3, { outcome: 'failed' })];
	const costFor = costsById({ 1: quote(1), 2: quote(2), 3: quote(null) });
	const star = starGroup(trackerRunReport(rows, costFor));
	expect(star).toMatchObject({
		priced: 2,
		ranged: 0,
		cost: 3,
		avg_cost_usd: 1.5,
		cost_per_success_usd: 1.5,
		avg_cost_range_usd: null,
		cost_per_success_range_usd: null
	});
	const unpricedRows = [row(4), row(5)];
	const unpricedStar = starGroup(
		trackerRunReport(
			unpricedRows,
			vi.fn(() => quote(null))
		)
	);
	expect(unpricedStar).toMatchObject({ avg_cost_usd: null, cost_per_success_usd: null });
	record('exact-costs', [
		{ name: 'priced runs average and unpriced runs are excluded', input: rows, output: star },
		{ name: 'all unpriced runs yield null averages', input: unpricedRows, output: unpricedStar }
	]);
});

test('ranged-costs: any ranged quote replaces exact averages with ranges', () => {
	const rows = [row(1), row(2)];
	const costFor = costsById({ 1: quote(1), 2: quote(null, 2, 5) });
	const star = starGroup(trackerRunReport(rows, costFor));
	expect(star).toMatchObject({
		ranged: 1,
		priced: 1,
		avg_cost_usd: null,
		cost_per_success_usd: null
	});
	expect(star.avg_cost_range_usd).toEqual([1.5, 3]);
	expect(star.cost_per_success_range_usd).toEqual([1.5, 3]);
	const failedRows = [row(3, { outcome: 'failed' }), row(4, { outcome: 'failed' })];
	const failedCosts = costsById({ 3: quote(1), 4: quote(null, 2, 5) });
	const failedStar = starGroup(trackerRunReport(failedRows, failedCosts));
	expect(failedStar.cost_per_success_range_usd).toBeNull();
	expect(failedStar.avg_cost_range_usd).toEqual([1.5, 3]);
	record('ranged-costs', [
		{ name: 'ranged quote turns averages into ranges', input: rows, output: star },
		{ name: 'failed-only group has no per-success range', input: failedRows, output: failedStar }
	]);
});

test('tokens-duration: sums tokens, nudges and redone runs and averages valid durations', () => {
	const rows = [
		row(1, {
			input_tokens: 1,
			output_tokens: 2,
			cache_read_tokens: 3,
			cache_write_tokens: 4,
			started_at: 0,
			ended_at: 120000,
			idle_nudges: 2,
			redone_by: 'x'
		}),
		row(2, { started_at: 500, ended_at: 400 }),
		row(3, { started_at: 0, ended_at: 240000, idle_nudges: 1 })
	];
	const costFor = vi.fn(() => quote(1));
	const star = starGroup(trackerRunReport(rows, costFor));
	expect(star).toMatchObject({
		tokens: 10,
		timed: 2,
		ms: 360000,
		avg_minutes: 3,
		idle_nudges: 3,
		redone: 1
	});
	const untimedRows = [row(4)];
	const untimedStar = starGroup(trackerRunReport(untimedRows, costFor));
	expect(untimedStar.avg_minutes).toBeNull();
	record('tokens-duration', [
		{ name: 'tokens, nudges, redone and valid durations sum', input: rows, output: star },
		{ name: 'group without timestamps has null average', input: untimedRows, output: untimedStar }
	]);
});
