import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type {
	Explanation,
	RequiredReason
} from '../../src/core/development-tooling/explanationTypes';
import { revisionReasons } from '../../src/utils/development-tooling/revisionReasons';

const parent = '0123456789abcdef0123456789abcdef01234567';
const longerBase = '89abcdef0123456789abcdef0123456789abcdef';

const reason: Explanation = {
	unit: 'function.revision-reasons',
	symbol: 'revisionReasons',
	file: 'src/utils/development-tooling/revisionReasons.ts',
	change: 'modified',
	from: 'before-fingerprint',
	to: 'after-fingerprint',
	behavior: 'Keep the explanation proved against the first parent.',
	simplification: { attempt: 'Use the exact changed step.', outcome: 'improved' },
	performance: { attempt: 'Avoid extra explanation copies.', outcome: 'improved' },
	recordedAt: '2026-11-29T00:00:00.000Z'
};

const own: RequiredReason = {
	unit: reason.unit,
	symbol: reason.symbol,
	file: 'src/utils/development-tooling/revisionReasons.ts',
	change: reason.change,
	from: reason.from,
	to: reason.to
};

test('Starts with no reason when there are no sources', () => {
	const input = { parent, own: [], noted: [], records: [] };
	const output = revisionReasons(input);
	expect(output).toEqual({ explanations: [], range: 0 });
	recordExampleCases(
		{
			unitId: 'function.revision-reasons',
			symbol: 'revisionReasons',
			state: 'starts-with-no-reason-when-there-are-no-sources',
			evidence: 'examples-cases',
			file: 'starts-with-no-reason-when-there-are-no-sources.json'
		},
		[{ name: 'empty notes and records with readable empty changes', input, output }]
	);
});

test("Keeps a reason proved against the commit's own parent", () => {
	const input = {
		parent,
		own: [own],
		noted: [reason],
		records: [{ base: parent, entries: [reason] }]
	};
	const output = revisionReasons(input);
	expect(output).toEqual({ explanations: [reason], range: 0 });
	expect(output.explanations).toHaveLength(1);
	recordExampleCases(
		{
			unitId: 'function.revision-reasons',
			symbol: 'revisionReasons',
			state: 'keeps-a-reason-proved-against-the-commit-s-own-parent',
			evidence: 'examples-cases',
			file: 'keeps-a-reason-proved-against-the-commit-s-own-parent.json'
		},
		[{ name: 'exact parent record keeps an explanation without needing its note', input, output }]
	);
});

test('Counts range-only reasons without a readable change', () => {
	const unclaimed: Explanation = {
		...reason,
		behavior: 'Keep a note that no longer-range record holds.'
	};
	const input = {
		parent,
		own: undefined,
		noted: [reason, unclaimed],
		records: [{ base: longerBase, entries: [reason] }]
	};
	const output = revisionReasons(input);
	expect(output).toEqual({ explanations: [unclaimed], range: 1 });
	recordExampleCases(
		{
			unitId: 'function.revision-reasons',
			symbol: 'revisionReasons',
			state: 'counts-range-only-reasons-without-a-readable-change',
			evidence: 'examples-cases',
			file: 'counts-range-only-reasons-without-a-readable-change.json'
		},
		[
			{
				name: 'longer-range note is counted while an unclaimed note remains visible',
				input,
				output
			}
		]
	);
});
