import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { renderQaSyncReport } from '../../src/workflows/agents-providers/run-qa-sync/renderQaSyncReport';

const unitId = 'workflow.agents-providers-run-qa-sync-render-qa-sync-report';
const symbol = 'renderQaSyncReport';

test('An applied empty run prints one line', () => {
	const report = { dryRun: false, threads: 0, actions: [], warnings: [], errors: [] };
	const output = renderQaSyncReport(report);
	expect(output).toBe('QA sync: 0 thread(s); did 0 action(s).');
	recordExampleCases(
		{ unitId, symbol, state: 'empty', evidence: 'examples-cases', file: 'empty.json' },
		[
			{
				name: 'applied empty run renders one summary line',
				input: report,
				output: { text: output }
			}
		]
	);
});

test('A dry run says nothing was written', () => {
	const report = { dryRun: true, threads: 2, actions: [], warnings: [], errors: [] };
	const output = renderQaSyncReport(report);
	expect(output).toBe('QA sync: 2 thread(s); dry run, nothing written; would do 0 action(s).');
	recordExampleCases(
		{ unitId, symbol, state: 'dry-run', evidence: 'examples-cases', file: 'dry-run.json' },
		[
			{
				name: 'dry run renders nothing-written wording with zero actions',
				input: report,
				output: { text: output }
			}
		]
	);
});

test('Actions, warnings and errors each get lines in order', () => {
	const report = {
		dryRun: false,
		threads: 1,
		actions: [
			{
				kind: 'label' as const,
				issue: 7,
				label: 'approved',
				reason: 'approval' as const,
				by: 'Ann'
			},
			{ kind: 'note' as const, issue: 8, item: 'abc123', text: 'one\ntwo' }
		],
		warnings: ['w'],
		errors: ['e']
	};
	const output = renderQaSyncReport(report);
	expect(output).toBe(
		'QA sync: 1 thread(s); did 2 action(s).\nlabel #7 "approved" (approval by Ann)\nnote abc123 for #8:\n  one\n  two\nwarning: w\nerror: e'
	);
	recordExampleCases(
		{ unitId, symbol, state: 'all-lines', evidence: 'examples-cases', file: 'all-lines.json' },
		[
			{
				name: 'label, note, warning and error lines appear in order',
				input: report,
				output: { text: output }
			}
		]
	);
});
