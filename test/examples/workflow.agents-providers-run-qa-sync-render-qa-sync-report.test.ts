import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { renderQaSyncReport } from '../../src/workflows/agents-providers/run-qa-sync/renderQaSyncReport';
import type { QaSyncReport } from '../../src/core/agents-providers/qaSync.types';

const unitId = 'workflow.agents-providers-run-qa-sync-render-qa-sync-report';
const symbol = 'renderQaSyncReport';

test('empty applied run prints one summary line', () => {
	const report: QaSyncReport = { dryRun: false, threads: 0, actions: [], warnings: [], errors: [] };
	const output = renderQaSyncReport(report);
	expect(output).toBe('QA sync: 0 thread(s); did 0 action(s).');
	recordExampleCases(
		{ unitId, symbol, state: 'empty', evidence: 'examples-cases', file: 'empty.json' },
		[{ name: 'applied empty run', input: report, output }]
	);
});

test('dry run says nothing was written', () => {
	const report: QaSyncReport = { dryRun: true, threads: 2, actions: [], warnings: [], errors: [] };
	const output = renderQaSyncReport(report);
	expect(output).toBe('QA sync: 2 thread(s); dry run, nothing written; would do 0 action(s).');
	recordExampleCases(
		{ unitId, symbol, state: 'dry-run', evidence: 'examples-cases', file: 'dry-run.json' },
		[{ name: 'dry run with two threads', input: report, output }]
	);
});

test('actions, warnings and errors each get lines in order', () => {
	const report: QaSyncReport = {
		dryRun: false,
		threads: 1,
		actions: [
			{ kind: 'label', issue: 7, label: 'approved', reason: 'approval', by: 'Ann' },
			{ kind: 'note', issue: 8, item: 'abc123', text: 'one\ntwo' }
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
		[{ name: 'actions, warnings and errors in order', input: report, output }]
	);
});
