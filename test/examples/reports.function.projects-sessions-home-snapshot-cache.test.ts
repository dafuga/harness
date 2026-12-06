import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { homeSnapshotFreshness } from '../../packages/reports/src/utils/projects-sessions/homeSnapshotCache';

const unitId = 'reports.function.projects-sessions-home-snapshot-cache';

test('Says updating while a read is running', () => {
	const savedDuringRefresh = homeSnapshotFreshness(1_700_000_000_000, true);
	const emptyDuringRefresh = homeSnapshotFreshness(null, true);
	expect(savedDuringRefresh).toBe('Updating…');
	expect(emptyDuringRefresh).toBe('Updating…');
	recordExampleCases(
		{
			unitId,
			symbol: 'homeSnapshotFreshness',
			state: 'says-updating-while-a-read-is-running',
			evidence: 'examples-cases',
			file: 'says-updating-while-a-read-is-running.json'
		},
		[
			{
				name: 'saved time while updating',
				input: { at: 1_700_000_000_000, updating: true },
				output: savedDuringRefresh
			},
			{
				name: 'no saved time while updating',
				input: { at: null, updating: true },
				output: emptyDuringRefresh
			}
		]
	);
});

test('Is empty without a saved time', () => {
	const output = homeSnapshotFreshness(null, false);
	expect(output).toBe('');
	recordExampleCases(
		{
			unitId,
			symbol: 'homeSnapshotFreshness',
			state: 'is-empty-without-a-saved-time',
			evidence: 'examples-cases',
			file: 'is-empty-without-a-saved-time.json'
		},
		[{ name: 'no saved time while idle', input: { at: null, updating: false }, output }]
	);
});

test('Shows a 24-hour as-of time', () => {
	const output = homeSnapshotFreshness(1_700_000_000_000, false);
	expect(output).toMatch(/^As of \d{2}:\d{2}$/);
	recordExampleCases(
		{
			unitId,
			symbol: 'homeSnapshotFreshness',
			state: 'shows-a-24-hour-as-of-time',
			evidence: 'examples-cases',
			file: 'shows-a-24-hour-as-of-time.json'
		},
		[
			{
				name: 'saved time while idle',
				input: { at: 1_700_000_000_000, updating: false },
				output
			}
		]
	);
});
