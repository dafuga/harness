import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { addQaLabel } from '../../src/services/agents-providers/qa-sync-service/addQaLabel';
import type {
	QaLabelRequest,
	QaRun
} from '../../src/services/agents-providers/qa-sync-service/qaRun.types';

const UNIT_ID = 'service.agents-providers-qa-sync-service-add-qa-label';
const request: QaLabelRequest = { issue: 5, label: 'QA: Ann', reason: 'approval', by: 'U1' };

interface Harness {
	run: QaRun;
	labels: ReturnType<typeof vi.fn>;
	addLabel: ReturnType<typeof vi.fn>;
	report: { dryRun: boolean; actions: unknown[]; warnings: string[] };
}

/** Builds a fake run with network-free ports. `present` is what the labels port returns. */
function makeHarness(
	present: string[] | undefined,
	options: { dryRun?: boolean; writeError?: Error } = {}
): Harness {
	const labels = vi.fn(async (_issue: number) => present);
	const addLabel = vi.fn(async (_issue: number, _label: string) => {
		if (options.writeError) throw options.writeError;
	});
	const report = { dryRun: options.dryRun ?? false, actions: [], warnings: [] };
	const run = { ports: { github: { labels, addLabel } }, report } as unknown as QaRun;
	return { run, labels, addLabel, report };
}

function observed(harness: Harness) {
	return {
		labelCalls: harness.labels.mock.calls,
		addLabelCalls: harness.addLabel.mock.calls,
		report: harness.report
	};
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'addQaLabel',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('A missing label is added and recorded', async () => {
	const present = ['bug'];
	const harness = makeHarness(present);
	await addQaLabel(harness.run, request);
	expect(harness.labels).toHaveBeenCalledWith(5);
	expect(harness.addLabel).toHaveBeenCalledTimes(1);
	expect(harness.addLabel).toHaveBeenCalledWith(5, 'QA: Ann');
	expect(harness.report.actions).toEqual([
		{ kind: 'label', issue: 5, label: 'QA: Ann', reason: 'approval', by: 'U1' }
	]);
	expect(harness.report.warnings).toEqual([]);

	const empty = makeHarness([]);
	await addQaLabel(empty.run, request);
	expect(empty.addLabel).toHaveBeenCalledWith(5, 'QA: Ann');
	expect(empty.report.actions).toEqual(harness.report.actions);
	expect(empty.report.warnings).toEqual([]);

	record('adds-missing-label', [
		{
			name: 'issue 5 has only "bug"; the label is added and recorded',
			input: { present, request },
			output: observed(harness)
		},
		{
			name: 'issue 5 has no labels; the label is added and recorded',
			input: { present: [], request },
			output: observed(empty)
		}
	]);
});

test('A label already present, in any case, is skipped', async () => {
	const present = ['qa: ann'];
	const harness = makeHarness(present);
	await addQaLabel(harness.run, request);
	expect(harness.addLabel).not.toHaveBeenCalled();
	expect(harness.report.actions).toEqual([]);
	expect(harness.report.warnings).toEqual([]);

	record('existing-label-skipped', [
		{
			name: 'issue 5 already has "qa: ann"; the differing case is skipped',
			input: { present, request },
			output: observed(harness)
		}
	]);
});

test('A number that is not a labellable issue warns', async () => {
	const harness = makeHarness(undefined);
	await addQaLabel(harness.run, request);
	expect(harness.report.warnings).toEqual(['#5 is not an issue; "QA: Ann" was not added.']);
	expect(harness.addLabel).not.toHaveBeenCalled();
	expect(harness.report.actions).toEqual([]);

	record('non-issue-warns', [
		{
			name: 'labels port returns undefined for #5; a warning is recorded and nothing is written',
			input: { present: undefined, request },
			output: observed(harness)
		}
	]);
});

test('A dry run records the action without writing', async () => {
	const harness = makeHarness([], { dryRun: true });
	await addQaLabel(harness.run, request);
	expect(harness.addLabel).not.toHaveBeenCalled();
	expect(harness.report.actions).toEqual([
		{ kind: 'label', issue: 5, label: 'QA: Ann', reason: 'approval', by: 'U1' }
	]);

	record('dry-run-records-only', [
		{
			name: 'dry run with no existing labels records the label action without calling addLabel',
			input: { dryRun: true, present: [], request },
			output: observed(harness)
		}
	]);
});

test('A failed write rejects and records nothing', async () => {
	const harness = makeHarness([], { writeError: new Error('denied') });
	await expect(addQaLabel(harness.run, request)).rejects.toThrow('denied');
	expect(harness.report.actions).toEqual([]);

	record('write-failure-not-recorded', [
		{
			name: 'addLabel rejects with "denied"; the call rejects and no action is recorded',
			input: { present: [], request },
			error: 'denied'
		}
	]);
});
