import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { sourceChanges } from '../../packages/desktop/src/utils/git-source-history/sourceChanges';

test('Returns no changes for empty or identical snapshots', () => {
	const emptyBefore = new Map<string, string>();
	const emptyAfter = new Map<string, string>();
	const emptyChanges = sourceChanges(emptyBefore, emptyAfter);
	expect(emptyChanges).toEqual([]);

	const identicalBefore = new Map([['src/app.ts', 'same source']]);
	const identicalAfter = new Map([['src/app.ts', 'same source']]);
	const identicalChanges = sourceChanges(identicalBefore, identicalAfter);
	expect(identicalChanges).toEqual([]);
	recordExampleCases(
		{
			unitId: 'desktop.function.source-changes',
			symbol: 'sourceChanges',
			state: 'returns-no-changes-for-empty-or-identical-snapshots',
			evidence: 'examples-cases',
			file: 'returns-no-changes-for-empty-or-identical-snapshots.json'
		},
		[
			{
				name: 'two empty source snapshots',
				input: { before: [], after: [] },
				output: emptyChanges
			},
			{
				name: 'separate maps with equal path contents',
				input: {
					before: [...identicalBefore],
					after: [...identicalAfter]
				},
				output: identicalChanges
			}
		]
	);
});

test('Labels additions removals and modified files', () => {
	const before = new Map([
		['src/deleted.ts', 'old file'],
		['src/modified.ts', 'old contents'],
		['src/unchanged.ts', 'same contents']
	]);
	const after = new Map([
		['src/added.ts', 'new file'],
		['src/modified.ts', 'new contents'],
		['src/unchanged.ts', 'same contents']
	]);
	const changes = sourceChanges(before, after);
	expect(changes).toEqual([
		{ path: 'src/added.ts', change: 'added' },
		{ path: 'src/deleted.ts', change: 'deleted' },
		{ path: 'src/modified.ts', change: 'modified' }
	]);
	recordExampleCases(
		{
			unitId: 'desktop.function.source-changes',
			symbol: 'sourceChanges',
			state: 'labels-additions-removals-and-modified-files',
			evidence: 'examples-cases',
			file: 'labels-additions-removals-and-modified-files.json'
		},
		[
			{
				name: 'one added, deleted, modified, and unchanged source path',
				input: { before: [...before], after: [...after] },
				output: changes
			}
		]
	);
});

test('Orders paths consistently with insertion order reversed', () => {
	const before = new Map([
		['report.ts', 'old report'],
		['alpha.ts', 'old alpha']
	]);
	const after = new Map([
		['report.ts', 'new report'],
		['alpha.ts', 'new alpha']
	]);
	const changes = sourceChanges(before, after);
	expect(changes).toEqual([
		{ path: 'alpha.ts', change: 'modified' },
		{ path: 'report.ts', change: 'modified' }
	]);
	recordExampleCases(
		{
			unitId: 'desktop.function.source-changes',
			symbol: 'sourceChanges',
			state: 'orders-paths-consistently-with-insertion-order-reversed',
			evidence: 'examples-cases',
			file: 'orders-paths-consistently-with-insertion-order-reversed.json'
		},
		[
			{
				name: 'report inserted before alpha in both source maps',
				input: { before: [...before], after: [...after] },
				output: changes
			}
		]
	);
});
