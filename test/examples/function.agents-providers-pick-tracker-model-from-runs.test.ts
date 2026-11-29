import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyTrackerTask } from '../../src/utils/agents-providers/classifyTrackerTask';
import { pickTrackerModel } from '../../src/utils/agents-providers/pickTrackerModel';
import { pickTrackerModelFromRuns } from '../../src/utils/agents-providers/pickTrackerModelFromRuns';
import { trackerModelHistory } from '../../src/utils/agents-providers/trackerRunReport';
import type { TrackerRunRow } from '../../src/utils/agents-providers/trackerRunReport.types';

const now = Date.parse('2026-12-01T00:00:00Z');

test('Pinned item ignores run history', () => {
	const item = { title: 'Fix login bug', model: 'sonnet' };
	const finished = vi.fn(() => []);
	const result = pickTrackerModelFromRuns(item, finished, { now });
	expect(finished).not.toHaveBeenCalled();
	expect(result).toEqual(pickTrackerModel(item, { now }));
	recordExampleCases(
		{
			unitId: 'function.agents-providers-pick-tracker-model-from-runs',
			symbol: 'pickTrackerModelFromRuns',
			state: 'pinned-item-ignores-run-history',
			evidence: 'examples-cases',
			file: 'pinned-item-ignores-run-history.json'
		},
		[{ name: 'pinned item', input: { item, finished: [], now }, output: result }]
	);
});

test('Unpinned item with no finished runs gets an empty history', () => {
	const item = { title: 'Update docs for tracker', project: 'harness' };
	const finished = vi.fn(() => []);
	const result = pickTrackerModelFromRuns(item, finished, { now });
	expect(finished).toHaveBeenCalledTimes(1);
	expect(result).toEqual(pickTrackerModel(item, { now, history: {} }));
	recordExampleCases(
		{
			unitId: 'function.agents-providers-pick-tracker-model-from-runs',
			symbol: 'pickTrackerModelFromRuns',
			state: 'unpinned-item-with-no-runs-gets-empty-history',
			evidence: 'examples-cases',
			file: 'unpinned-item-with-no-runs-gets-empty-history.json'
		},
		[{ name: 'unpinned item with no runs', input: { item, finished: [], now }, output: result }]
	);
});

test('Unpinned item learns from finished runs of the same project', () => {
	const item = { title: 'Update docs for tracker', project: 'harness' };
	const rows: TrackerRunRow[] = [1, 2, 3].map((n) => ({
		node: 'box',
		id: n,
		item_id: `x${n}`,
		state: 'finished',
		cli: 'claude',
		model: 'claude-haiku-5-5',
		rung: 'haiku',
		project: 'harness',
		outcome: 'done'
	}));
	const finished = vi.fn(() => rows);
	const result = pickTrackerModelFromRuns(item, finished, { now });
	const history = trackerModelHistory(rows, {
		kind: classifyTrackerTask(item),
		project: 'harness'
	});
	expect(history).toEqual({ haiku: { ok: 3, fail: 0 } });
	expect(result).toEqual(
		pickTrackerModel(item, {
			now,
			history: trackerModelHistory(rows, {
				kind: classifyTrackerTask(item),
				project: 'harness'
			})
		})
	);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-pick-tracker-model-from-runs',
			symbol: 'pickTrackerModelFromRuns',
			state: 'unpinned-item-learns-from-same-project-runs',
			evidence: 'examples-cases',
			file: 'unpinned-item-learns-from-same-project-runs.json'
		},
		[
			{
				name: 'three successful same-project runs',
				input: { item, finished: rows, now },
				output: result
			}
		]
	);
});
