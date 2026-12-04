import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { checkTrackerItem } from '../../src/utils/projects-sessions/checkTrackerItem';
import type { TrackerMatchRow } from '../../src/utils/projects-sessions/checkTrackerItem.types';

const probe = 'Renew sponsor account resources jungle';

test('Finds an open duplicate with the same words', () => {
	const rows: TrackerMatchRow[] = [
		{
			id: 'a1',
			title: 'Renew sponsor account resources on Jungle',
			status: 'open',
			agent: 'harbor'
		}
	];
	const result = checkTrackerItem(rows, 'Renew sponsor account resources jungle', {
		agent: 'harbor'
	});
	expect(result.ignored).toEqual([]);
	expect(result.open).toEqual([
		{
			id: 'a1',
			title: 'Renew sponsor account resources on Jungle',
			status: 'open',
			agent: 'harbor',
			owner: null,
			question: null,
			needs_daniel: false,
			score: 1,
			shared: ['renew', 'sponsor', 'account', 'resource', 'jungle'],
			same_agent: true
		}
	]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-check-tracker-item',
			symbol: 'checkTrackerItem',
			state: 'finds-an-open-duplicate-with-the-same-words',
			evidence: 'examples-cases',
			file: 'finds-an-open-duplicate-with-the-same-words.json'
		},
		[
			{
				name: 'open duplicate with matching words and agent',
				input: { rows, text: probe, options: { agent: 'harbor' } },
				output: result
			}
		]
	);
});

test('Reports an ignored match by containment', () => {
	const rows: TrackerMatchRow[] = [
		{
			id: 'i1',
			title: 'Sponsor account resources renewal',
			status: 'ignored',
			ignored_reason: 'handled',
			ignored_by: 'daniel'
		}
	];
	const result = checkTrackerItem(rows, probe);
	expect(result.open).toEqual([]);
	expect(result.ignored[0]).toMatchObject({
		score: 0.75,
		shared: ['sponsor', 'account', 'resource'],
		ignored_reason: 'handled',
		ignored_by: 'daniel',
		ignored_at: null,
		ignored_until: null
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-check-tracker-item',
			symbol: 'checkTrackerItem',
			state: 'reports-an-ignored-match-by-containment',
			evidence: 'examples-cases',
			file: 'reports-an-ignored-match-by-containment.json'
		},
		[
			{
				name: 'ignored title contains three search words',
				input: { rows, text: probe },
				output: result
			}
		]
	);
});

test('Skips done, deleted and excluded rows', () => {
	const title = 'Renew sponsor account resources on Jungle';
	const rows: TrackerMatchRow[] = [
		{ id: 'd1', title, status: 'done' },
		{ id: 'd2', title, status: 'open', deleted: 1 },
		{ id: 'x1', title, status: 'open' }
	];
	const excluded = checkTrackerItem(rows, probe, { excludeId: 'x1' });
	const fillerOnly = checkTrackerItem(rows, 'please do it now');
	expect(excluded).toEqual({ ignored: [], open: [] });
	expect(fillerOnly).toEqual({ ignored: [], open: [] });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-check-tracker-item',
			symbol: 'checkTrackerItem',
			state: 'skips-done-deleted-and-excluded-rows',
			evidence: 'examples-cases',
			file: 'skips-done-deleted-and-excluded-rows.json'
		},
		[
			{
				name: 'done deleted and excluded matching rows',
				input: { rows, text: probe, options: { excludeId: 'x1' } },
				output: excluded
			},
			{
				name: 'search made only of filler words',
				input: { rows, text: 'please do it now' },
				output: fillerOnly
			}
		]
	);
});

test('Rejects empty search text', () => {
	const captureError = (text: string | null) => {
		try {
			checkTrackerItem([], text);
			return undefined;
		} catch (error) {
			return error;
		}
	};
	const blank = captureError('   ');
	const missing = captureError(null);
	for (const error of [blank, missing]) {
		expect(error).toBeInstanceOf(Error);
		expect(error).toMatchObject({ message: 'check needs some text to search for', status: 400 });
	}
	const output = (error: unknown) => {
		if (!(error instanceof Error)) return { present: false };
		return {
			present: true,
			message: error.message,
			status: 'status' in error ? error.status : null
		};
	};
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-check-tracker-item',
			symbol: 'checkTrackerItem',
			state: 'rejects-empty-search-text',
			evidence: 'examples-cases',
			file: 'rejects-empty-search-text.json'
		},
		[
			{ name: 'whitespace search text', input: { rows: [], text: '   ' }, output: output(blank) },
			{ name: 'null search text', input: { rows: [], text: null }, output: output(missing) }
		]
	);
});
