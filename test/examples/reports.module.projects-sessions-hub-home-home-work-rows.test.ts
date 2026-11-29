import { test } from 'vitest';
import {
	workRow,
	queuedReason
} from '../../packages/reports/src/lib/projects-sessions/hub-home/homeWorkRows';
import type { ItemWork } from '../../packages/reports/src/lib/projects-sessions/hub-home/homeLive.types';
import type {
	IncludedTrackerItem,
	TrackerRunRecord
} from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const now = Date.parse('2026-11-29T12:00:00.000Z');

function item(overrides: Partial<IncludedTrackerItem> = {}): IncludedTrackerItem {
	return {
		id: 'task-17',
		agent: 'reports',
		title: 'Refresh the project report',
		status: 'in_progress',
		updated_at: '2026-11-29T11:45:00Z',
		computer: null,
		model: null,
		...overrides
	};
}

function work(record: IncludedTrackerItem): ItemWork {
	return { item: record, runs: [], offline: new Set(), now };
}

test('Builds a row from the item when the run is absent', () => {
	const input = {
		work: work(item({ computer: 'item-computer', model: 'item-model' })),
		state: 'running' as const,
		runs: []
	};
	const output = workRow(input.work, input.state);
	expect(output).toMatchObject({
		key: 'item:task-17',
		title: 'Refresh the project report',
		status: 'in_progress',
		computer: 'item-computer',
		model: 'item-model',
		updatedAt: '2026-11-29T11:45:00.000Z'
	});
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-rows',
			symbol: 'workRow',
			state: 'builds-a-row-from-the-item-when-the-run-is-absent',
			evidence: 'examples-cases',
			file: 'builds-a-row-from-the-item-when-the-run-is-absent.json'
		},
		[{ name: 'uses item facts without a run', input: { ...input, now }, output }]
	);
});

test('Uses run identifiers model effort and start time', () => {
	const run = {
		id: 83,
		node: 'mac-studio',
		item_id: 'task-17',
		state: 'running',
		ended_at: null,
		model: 'gpt-6.2-sol',
		effort: 'medium',
		started_at: Date.parse('2026-11-29T11:50:00Z')
	} satisfies TrackerRunRecord;
	const input = { work: work(item({ computer: 'item-computer', model: 'item-model' })), run };
	const output = workRow(input.work, 'running', input.run);
	expect(output).toMatchObject({
		key: 'run:mac-studio:83',
		runId: 83,
		computer: 'mac-studio',
		model: 'gpt-6.2-sol:medium',
		startedAt: '2026-11-29T11:50:00.000Z'
	});
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-rows',
			symbol: 'workRow',
			state: 'uses-run-identifiers-model-effort-and-start-time',
			evidence: 'examples-cases',
			file: 'uses-run-identifiers-model-effort-and-start-time.json'
		},
		[{ name: 'uses the newest run facts', input: { ...input, now }, output }]
	);
});

test('Describes why queued work is waiting', () => {
	const record = item();
	const capacityRun = {
		id: 84,
		item_id: record.id,
		state: 'queued',
		ended_at: null,
		failure_reason: 'Tracker host is at session capacity'
	} satisfies TrackerRunRecord;
	const shortRun = { ...capacityRun, failure_reason: 'Waiting on review' };
	const capacity = queuedReason(capacityRun);
	const short = queuedReason(shortRun);
	const absent = queuedReason();
	const rowInput = work(record);
	const row = workRow(rowInput, 'queued', capacityRun);
	expect(capacity).toBe('Waiting for a slot');
	expect(short).toBe('Waiting on review');
	expect(absent).toBe('Waiting to start');
	expect(row.now).toBe('Waiting for a slot');
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-rows',
			symbol: 'queuedReason',
			state: 'describes-why-queued-work-is-waiting',
			evidence: 'examples-cases',
			file: 'describes-why-queued-work-is-waiting.json'
		},
		[
			{ name: 'session capacity has a clear explanation', input: capacityRun, output: capacity },
			{ name: 'short reasons remain visible', input: shortRun, output: short },
			{ name: 'missing reasons use the default', input: {}, output: absent }
		]
	);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-rows',
			symbol: 'workRow',
			state: 'describes-why-queued-work-is-waiting',
			evidence: 'examples-cases',
			file: 'describes-why-queued-work-is-waiting.json'
		},
		[
			{
				name: 'queued row uses its run explanation as now',
				input: { work: rowInput, state: 'queued', run: capacityRun, now },
				output: row
			}
		]
	);
});
