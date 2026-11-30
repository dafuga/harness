import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { addQaLabel } from '../../src/services/agents-providers/qa-sync-service/addQaLabel';
import type { QaRun } from '../../src/services/agents-providers/qa-sync-service/qaRun.types';

const UNIT_ID = 'service.agents-providers-qa-sync-service-add-qa-label';
const SYMBOL = 'addQaLabel';
const REQUEST = { issue: 5, label: 'QA: Ann', reason: 'approval', by: 'U1' };

function makeRun(present: string[] | undefined, dryRun = false) {
	const labels = vi.fn(async () => present);
	const addLabel = vi.fn(async () => {});
	const run = {
		ports: { github: { labels, addLabel } },
		report: { dryRun, actions: [], warnings: [] }
	} as unknown as QaRun;
	return { run, labels, addLabel };
}

function recordCases(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('a missing label is added and recorded', async () => {
	const { run, labels, addLabel } = makeRun(['bug']);
	await addQaLabel(run, REQUEST);
	expect(labels).toHaveBeenCalledWith(5);
	expect(addLabel).toHaveBeenCalledTimes(1);
	expect(addLabel).toHaveBeenCalledWith(5, 'QA: Ann');
	expect(run.report.actions).toEqual([
		{ kind: 'label', issue: 5, label: 'QA: Ann', reason: 'approval', by: 'U1' }
	]);
	expect(run.report.warnings).toEqual([]);

	const empty = makeRun([]);
	await addQaLabel(empty.run, REQUEST);
	expect(empty.addLabel).toHaveBeenCalledWith(5, 'QA: Ann');
	expect(empty.run.report.actions).toHaveLength(1);
	expect(empty.run.report.warnings).toEqual([]);

	recordCases('adds-missing-label', [
		{
			name: 'label missing from issue is added',
			input: REQUEST,
			output: run.report.actions
		},
		{ name: 'empty label list adds the label', input: REQUEST, output: empty.run.report.actions }
	]);
});

test('a label already present, in any case, is skipped', async () => {
	const { run, addLabel } = makeRun(['qa: ann']);
	await addQaLabel(run, REQUEST);
	expect(addLabel).not.toHaveBeenCalled();
	expect(run.report.actions).toEqual([]);
	expect(run.report.warnings).toEqual([]);

	recordCases('existing-label-skipped', [
		{ name: 'lowercase duplicate label is skipped', input: REQUEST, output: [] }
	]);
});

test('a number that is not a labellable issue warns', async () => {
	const { run, addLabel } = makeRun(undefined);
	await addQaLabel(run, REQUEST);
	expect(run.report.warnings).toEqual(['#5 is not an issue; "QA: Ann" was not added.']);
	expect(addLabel).not.toHaveBeenCalled();
	expect(run.report.actions).toEqual([]);

	recordCases('non-issue-warns', [
		{
			name: 'unlabellable number produces a warning',
			input: REQUEST,
			output: run.report.warnings
		}
	]);
});

test('a dry run records the action without writing', async () => {
	const { run, addLabel } = makeRun([], true);
	await addQaLabel(run, REQUEST);
	expect(addLabel).not.toHaveBeenCalled();
	expect(run.report.actions).toHaveLength(1);
	expect(run.report.actions[0]).toEqual({
		kind: 'label',
		issue: 5,
		label: 'QA: Ann',
		reason: 'approval',
		by: 'U1'
	});

	recordCases('dry-run-records-only', [
		{ name: 'dry run records one label action', input: REQUEST, output: run.report.actions }
	]);
});

test('a failed write rejects and records nothing', async () => {
	const { run, addLabel } = makeRun([]);
	addLabel.mockRejectedValueOnce(new Error('denied'));
	let error: unknown;
	try {
		await addQaLabel(run, REQUEST);
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(Error);
	expect((error as Error).message).toBe('denied');
	expect(run.report.actions).toEqual([]);

	recordCases('write-failure-not-recorded', [
		{ name: 'rejected write surfaces the error', input: REQUEST, error: 'denied' }
	]);
});
