import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerRunReport } from '../../src/utils/agents-providers/trackerRunReport';
import type { TrackerRunRow } from '../../src/utils/agents-providers/trackerRunReport.types';
import type { TaskApiCost } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';

const priced: TaskApiCost = {
	usd: 0.5,
	minimumUsd: null,
	maximumUsd: null,
	basis: 'cli-reported',
	rateCard: 'test',
	source: null,
	note: ''
};

const base = {
	node: 'mac',
	item_id: 'i',
	cli: 'claude',
	model: 'haiku',
	rung: 'haiku'
};

function record(
	state: string,
	name: string,
	input: Record<string, unknown>,
	output: ReturnType<typeof trackerRunReport>
) {
	recordExampleCases(
		{
			unitId: 'function.agents-providers-tracker-run-report',
			symbol: 'trackerRunReport',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name, input, output }]
	);
}

test('Rolls up finished runs per rung and kind with averages', () => {
	const rows: TrackerRunRow[] = [
		{
			...base,
			id: 1,
			kind: 'module',
			state: 'finished',
			outcome: 'done',
			started_at: 0,
			ended_at: 120000
		},
		{
			...base,
			id: 2,
			kind: 'module',
			state: 'finished',
			outcome: 'failed',
			started_at: 0,
			ended_at: 60000
		}
	];
	const report = trackerRunReport(rows, () => priced);
	expect(
		report.map((g) => [
			g.rung,
			g.kind,
			g.runs,
			g.done,
			g.failed,
			g.success_rate,
			g.cost,
			g.priced,
			g.avg_cost_usd,
			g.cost_per_success_usd,
			g.avg_cost_range_usd,
			g.avg_minutes
		])
	).toEqual([
		['haiku', '*', 2, 1, 1, 0.5, 1, 2, 0.5, 1, null, 1.5],
		['haiku', 'module', 2, 1, 1, 0.5, 1, 2, 0.5, 1, null, 1.5]
	]);
	record(
		'rolls-up-finished-runs-per-rung-and-kind-with-averages',
		'two finished module attempts with reported prices and durations',
		{ rows, cost: priced },
		report
	);
});

test('Ignores runs that have not finished', () => {
	const rows: TrackerRunRow[] = [{ ...base, id: 1, kind: 'module', state: 'running' }];
	let calls = 0;
	const report = trackerRunReport(rows, () => {
		calls++;
		return priced;
	});
	expect(report).toEqual([]);
	expect(calls).toBe(0);
	record(
		'ignores-runs-that-have-not-finished',
		'running attempt is excluded without pricing',
		{ rows },
		report
	);
});

test('Reports a cost range when only estimates exist', () => {
	const rows: TrackerRunRow[] = [{ ...base, id: 1, state: 'finished', outcome: 'done' }];
	const estimate: TaskApiCost = { ...priced, usd: null, minimumUsd: 0.1, maximumUsd: 0.3 };
	const report = trackerRunReport(rows, () => estimate);
	expect(
		report.map((g) => [
			g.kind,
			g.ranged,
			g.priced,
			g.avg_cost_usd,
			g.cost_per_success_usd,
			g.avg_cost_range_usd,
			g.cost_per_success_range_usd,
			g.timed,
			g.avg_minutes
		])
	).toEqual([
		['*', 1, 0, null, null, [0.1, 0.3], [0.1, 0.3], 0, null],
		['?', 1, 0, null, null, [0.1, 0.3], [0.1, 0.3], 0, null]
	]);
	record(
		'reports-a-cost-range-when-only-estimates-exist',
		'finished attempt without timing or kind and with estimated bounds',
		{ rows, cost: estimate },
		report
	);
});
