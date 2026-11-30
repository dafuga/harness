import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerRunReport } from '../../src/utils/agents-providers/trackerRunReport';
import type { TrackerRunRow } from '../../src/utils/agents-providers/trackerRunReport.types';

type Quote = { usd: number | null; minimumUsd: number | null; maximumUsd: number | null };

function row(id: number, overrides: Partial<TrackerRunRow> = {}): TrackerRunRow {
	return {
		node: 'n',
		id,
		item_id: `i${id}`,
		state: 'finished',
		outcome: 'done',
		cli: 'claude',
		model: 'm',
		rung: 'haiku',
		kind: 'docs',
		...overrides
	};
}

function priced(usd: number): Quote {
	return { usd, minimumUsd: usd, maximumUsd: usd };
}

const unpriced: Quote = { usd: null, minimumUsd: null, maximumUsd: null };

function quoteFor(quotes: Quote[]) {
	const costFor = vi.fn((_row: TrackerRunRow) => quotes.shift() as never);
	return costFor;
}

function group(result: ReturnType<typeof trackerRunReport>, rung: string, kind: string) {
	return result.find((g) => g.rung === rung && g.kind === kind);
}

function record(state: string, title: string, input: unknown, output: unknown) {
	recordExampleCases(
		{
			unitId: 'function.agents-providers-tracker-run-report',
			symbol: 'trackerRunReport',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: title, input, output }]
	);
}

test('unfinished rows are ignored and never priced', () => {
	const rows = [row(1, { state: 'running' }), row(2, { state: 'queued' })];
	const costFor = quoteFor([]);
	const result = trackerRunReport(rows, costFor);
	expect(result).toEqual([]);
	expect(costFor).not.toHaveBeenCalled();
	record('unfinished-ignored', 'running and queued rows report nothing', { rows }, result);
});

test('each run counts in its kind and the all-kinds group, sorted by rung with star first', () => {
	const rows = [
		row(1, { rung: 'sonnet', kind: 'test' }),
		row(2, { rung: 'haiku', kind: 'triage' }),
		row(3, { rung: 'haiku', kind: 'docs' }),
		row(4, { rung: 'haiku', kind: null })
	];
	const result = trackerRunReport(rows, () => unpriced as never);
	expect(result.map((g) => [g.rung, g.kind])).toEqual([
		['haiku', '*'],
		['haiku', '?'],
		['haiku', 'docs'],
		['haiku', 'triage'],
		['sonnet', '*'],
		['sonnet', 'test']
	]);
	expect(group(result, 'haiku', '*')?.runs).toBe(3);
	record('grouping-order', 'kind and all-kinds groups sorted by rung', { rows }, result);
});

test('outcomes are bucketed and success rate uses only decided runs', () => {
	const outcomes = [
		'done',
		'failed',
		'rejected',
		'timed_out',
		'blocked',
		'abandoned',
		null
	] as const;
	const rows = outcomes.map((outcome, i) => row(i + 1, { outcome }));
	const result = trackerRunReport(rows, () => unpriced as never);
	expect(group(result, 'haiku', '*')).toMatchObject({
		runs: 7,
		done: 1,
		failed: 3,
		blocked: 1,
		other: 2,
		success_rate: 0.25
	});
	const blockedOnly = trackerRunReport(
		[row(9, { outcome: 'blocked', rung: 'sonnet', kind: 'test' })],
		() => unpriced as never
	);
	expect(group(blockedOnly, 'sonnet', '*')?.success_rate).toBeNull();
	record('outcomes-success-rate', 'outcome buckets and decided success rate', { outcomes }, result);
});

test('averages exact costs over priced runs only', () => {
	const rows = [row(1), row(2), row(3, { outcome: 'failed' })];
	const result = trackerRunReport(rows, quoteFor([priced(1), priced(2), unpriced]));
	expect(group(result, 'haiku', '*')).toMatchObject({
		priced: 2,
		ranged: 0,
		cost: 3,
		avg_cost_usd: 1.5,
		cost_per_success_usd: 1.5,
		avg_cost_range_usd: null,
		cost_per_success_range_usd: null
	});
	const allUnpriced = trackerRunReport(rows, quoteFor([unpriced, unpriced, unpriced]));
	expect(group(allUnpriced, 'haiku', '*')).toMatchObject({
		avg_cost_usd: null,
		cost_per_success_usd: null
	});
	record('exact-costs', 'exact costs averaged over priced runs', { rows }, result);
});

test('any ranged quote replaces exact averages with ranges', () => {
	const rows = [row(1), row(2)];
	const ranged: Quote = { usd: null, minimumUsd: 2, maximumUsd: 5 };
	const result = trackerRunReport(rows, quoteFor([priced(1), ranged]));
	expect(group(result, 'haiku', '*')).toMatchObject({
		ranged: 1,
		priced: 1,
		avg_cost_usd: null,
		cost_per_success_usd: null,
		avg_cost_range_usd: [1.5, 3],
		cost_per_success_range_usd: [1.5, 3]
	});
	const failedRows = [row(3, { outcome: 'failed' }), row(4, { outcome: 'failed' })];
	const failed = trackerRunReport(failedRows, quoteFor([priced(1), ranged]));
	expect(group(failed, 'haiku', '*')).toMatchObject({
		cost_per_success_range_usd: null,
		avg_cost_range_usd: [1.5, 3]
	});
	record('ranged-costs', 'ranged quotes replace exact averages', { rows }, result);
});

test('sums tokens, nudges and redone runs and averages valid durations', () => {
	const rows = [
		row(1, {
			input_tokens: 1,
			output_tokens: 2,
			cache_read_tokens: 3,
			cache_write_tokens: 4,
			started_at: 0,
			ended_at: 120_000,
			idle_nudges: 2,
			redone_by: 'x'
		}),
		row(2, { started_at: 500, ended_at: 400 }),
		row(3, { started_at: 0, ended_at: 240_000, idle_nudges: 1 })
	];
	const result = trackerRunReport(rows, () => unpriced as never);
	expect(group(result, 'haiku', '*')).toMatchObject({
		tokens: 10,
		timed: 2,
		ms: 360_000,
		avg_minutes: 3,
		idle_nudges: 3,
		redone: 1
	});
	const untimed = trackerRunReport([row(4)], () => unpriced as never);
	expect(group(untimed, 'haiku', '*')?.avg_minutes).toBeNull();
	record('tokens-duration', 'tokens, nudges, redone and durations', { rows }, result);
});
