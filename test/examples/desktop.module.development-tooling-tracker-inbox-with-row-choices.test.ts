import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withRowChoices } from '../../packages/desktop/src/lib/development-tooling/tracker-inbox/withRowChoices';
import type {
	InboxDetail,
	InboxRow,
	TrackerInboxSource
} from '../../packages/desktop/src/models/development-tooling/TrackerInbox.types';

const unitId = 'desktop.module.development-tooling-tracker-inbox-with-row-choices';

function detail(flag: InboxDetail['flag']): InboxDetail {
	return {
		header: {
			id: 'item-1',
			title: 'Review',
			project: 'demo',
			status: 'active',
			updatedAt: '2026-11-29T10:00:00Z',
			dueAt: null
		},
		notes: [],
		flag,
		runs: [],
		revision: 'revision-2'
	};
}

function sourceFor(value: InboxDetail | undefined): Pick<TrackerInboxSource, 'detail'> {
	return {
		detail: async () => ({
			value,
			freshness: 'current',
			lastSyncedAt: '2026-11-29T10:00:00Z',
			partial: false
		})
	};
}

test('Leaves ordinary rows alone', async () => {
	const row: InboxRow = {
		header: {
			id: 'item-1',
			title: 'Ordinary',
			project: 'demo',
			status: 'active',
			updatedAt: null,
			dueAt: null
		},
		bucket: 'active'
	};
	let calls = 0;
	const result = await withRowChoices(
		{
			detail: async () => {
				calls += 1;
				return { freshness: 'current', lastSyncedAt: null, partial: false };
			}
		},
		[row]
	);
	expect(result[0]).toBe(row);
	expect(calls).toBe(0);
	recordExampleCases(
		{
			unitId,
			symbol: 'withRowChoices',
			state: 'leaves-ordinary-rows-alone',
			evidence: 'examples-cases',
			file: 'leaves-ordinary-rows-alone.json'
		},
		[
			{
				name: 'row without ask passes through without detail lookup',
				input: { rows: [row], detailCalls: calls },
				output: result
			}
		]
	);
});

test('Uses the open flag from the fetched row revision', async () => {
	const row: InboxRow = {
		header: {
			id: 'item-1',
			title: 'Review',
			project: 'demo',
			status: 'active',
			updatedAt: null,
			dueAt: null
		},
		bucket: 'needs-you',
		ask: { question: 'Original question?', since: '2026-11-29T09:00:00Z' }
	};
	const original = globalThis.structuredClone(row);
	const review = detail({
		state: 'open',
		at: '2026-11-29T09:00:00Z',
		question: 'Fetched question?',
		options: [{ label: 'Proceed', effect: 'continue' }]
	});
	const result = await withRowChoices(sourceFor(review), [row]);
	expect(result[0].ask?.question).toBe('Fetched question?');
	expect(result[0].review).toBe(review);
	expect(row).toEqual(original);
	recordExampleCases(
		{
			unitId,
			symbol: 'withRowChoices',
			state: 'uses-the-open-flag-from-the-fetched-row-revision',
			evidence: 'examples-cases',
			file: 'uses-the-open-flag-from-the-fetched-row-revision.json'
		},
		[
			{
				name: 'open detail supplies its question and exact review revision',
				input: { row, detail: review },
				output: result
			}
		]
	);
});

test('Preserves the original ask if choices are unavailable', async () => {
	const row: InboxRow = {
		header: {
			id: 'item-1',
			title: 'Review',
			project: 'demo',
			status: 'active',
			updatedAt: null,
			dueAt: null
		},
		bucket: 'needs-you',
		ask: { question: 'Keep this question?', since: '2026-11-29T09:00:00Z' }
	};
	const failed = await withRowChoices(
		{
			detail: async () => {
				throw new Error('detail unavailable');
			}
		},
		[row]
	);
	const closedDetail = detail({
		state: 'closed',
		at: '2026-11-29T09:00:00Z',
		question: 'Closed question?',
		options: [{ label: 'Done', effect: 'finish' }]
	});
	const closed = await withRowChoices(sourceFor(closedDetail), [row]);
	const noOptionsDetail = detail({
		state: 'open',
		at: '2026-11-29T09:00:00Z',
		question: 'No choices?',
		options: undefined
	});
	const noOptions = await withRowChoices(sourceFor(noOptionsDetail), [row]);
	for (const result of [failed, closed, noOptions]) expect(result[0]).toBe(row);
	recordExampleCases(
		{
			unitId,
			symbol: 'withRowChoices',
			state: 'preserves-the-original-ask-if-choices-are-unavailable',
			evidence: 'examples-cases',
			file: 'preserves-the-original-ask-if-choices-are-unavailable.json'
		},
		[
			{ name: 'detail lookup rejects', input: { row, detail: 'rejected' }, output: failed },
			{ name: 'fetched flag is not open', input: { row, detail: closedDetail }, output: closed },
			{
				name: 'open flag has no options',
				input: { row, detail: noOptionsDetail },
				output: noOptions
			}
		]
	);
});
