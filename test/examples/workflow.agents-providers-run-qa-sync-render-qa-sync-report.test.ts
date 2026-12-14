import { test } from 'vitest';
import { renderQaSyncReport } from '../../src/workflows/agents-providers/run-qa-sync/renderQaSyncReport';
import type { QaSyncReport } from '../../src/core/agents-providers/qaSync.types';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const unitId = 'workflow.agents-providers-run-qa-sync-render-qa-sync-report';

test('Renders each action, warning and error on its own line', () => {
	const report: QaSyncReport = {
		dryRun: false,
		threads: 2,
		actions: [
			{ kind: 'label', issue: 7, label: 'QA: Ana', reason: 'approval', by: 'U1' },
			{ kind: 'note', issue: 7, item: 'abc123', text: 'one\ntwo' }
		],
		warnings: ['w1'],
		errors: ['e1']
	};
	const output = renderQaSyncReport(report);
	const expected =
		'QA sync: 2 thread(s); did 2 action(s).\nlabel #7 "QA: Ana" (approval by U1)\nnote abc123 for #7:\n  one\n  two\nwarning: w1\nerror: e1';
	recordExampleCases(
		{
			unitId,
			symbol: 'renderQaSyncReport',
			state: 'renders-actions-warnings-and-errors',
			evidence: 'examples-cases',
			file: 'renders-actions-warnings-and-errors.json'
		},
		[
			{
				name: 'a label, a multi-line note, one warning and one error',
				input: report,
				output
			}
		]
	);
	expect(output).toBe(expected);
});

test('Renders only the header for an empty dry run', () => {
	const report: QaSyncReport = {
		dryRun: true,
		threads: 0,
		actions: [],
		warnings: [],
		errors: []
	};
	const output = renderQaSyncReport(report);
	const expected = 'QA sync: 0 thread(s); dry run, nothing written; would do 0 action(s).';
	recordExampleCases(
		{
			unitId,
			symbol: 'renderQaSyncReport',
			state: 'renders-empty-dry-run-header',
			evidence: 'examples-cases',
			file: 'renders-empty-dry-run-header.json'
		},
		[
			{
				name: 'a dry run with no threads, actions, warnings or errors',
				input: report,
				output
			}
		]
	);
	expect(output).toBe(expected);
});
