import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { addQaLabel } from '../../src/services/agents-providers/qa-sync-service/addQaLabel';
import type {
	QaLabelRequest,
	QaRun
} from '../../src/services/agents-providers/qa-sync-service/qaRun.types';

const unitId = 'service.agents-providers-qa-sync-service-add-qa-label';

function fakeRun(labels: () => Promise<string[] | undefined>, dryRun = false) {
	const addLabel = vi.fn(async (_issue: number, _label: string) => {});
	const github = { labels: vi.fn(labels), addLabel };
	const actions: unknown[] = [];
	const warnings: string[] = [];
	const report = { dryRun, threads: 0, actions, warnings, errors: [] };
	const run = { ports: { github }, report } as unknown as QaRun;
	return { run, github, actions, warnings };
}

function record(
	state: string,
	name: string,
	input: unknown,
	output: Omit<ReturnType<typeof fakeRun>, 'run'> & { returned: unknown }
) {
	recordExampleCases(
		{ unitId, symbol: 'addQaLabel', state, evidence: 'examples-cases', file: `${state}.json` },
		[
			{
				name,
				input,
				output: {
					returnsUndefined: output.returned === undefined,
					addLabelCalls: output.github.addLabel.mock.calls,
					actions: output.actions,
					warnings: output.warnings
				}
			}
		]
	);
}

test('Adds a missing label and records the action', async () => {
	const { run, github, actions, warnings } = fakeRun(async () => ['bug']);
	const request: QaLabelRequest = { issue: 12, label: 'QA: Ana', reason: 'approval', by: 'U1' };
	const returned = await addQaLabel(run, request);

	expect(github.addLabel).toHaveBeenCalledTimes(1);
	expect(github.addLabel).toHaveBeenCalledWith(12, 'QA: Ana');
	expect(actions).toEqual([
		{ kind: 'label', issue: 12, label: 'QA: Ana', reason: 'approval', by: 'U1' }
	]);
	expect(returned).toBeUndefined();
	record(
		'adds-missing-label-and-records-action',
		'an issue without the label gets it once and the action is recorded',
		{ request, labels: ['bug'], dryRun: false },
		{ returned, github, actions, warnings }
	);
});

test('Skips a label the issue already has in any letter case', async () => {
	const { run, github, actions, warnings } = fakeRun(async () => ['qa: ana']);
	const request: QaLabelRequest = { issue: 12, label: 'QA: Ana', reason: 'approval', by: 'U1' };
	const returned = await addQaLabel(run, request);

	expect(github.addLabel).not.toHaveBeenCalled();
	expect(actions).toEqual([]);
	expect(warnings).toEqual([]);
	expect(returned).toBeUndefined();
	record(
		'skips-label-already-present-case-insensitively',
		'a label differing only in letter case from an existing label is not written',
		{ request, labels: ['qa: ana'], dryRun: false },
		{ returned, github, actions, warnings }
	);
});

test('Records the action without writing in a dry run', async () => {
	const { run, github, actions, warnings } = fakeRun(async () => [], true);
	const request: QaLabelRequest = { issue: 5, label: 'retest', reason: 'retest', by: 'U2' };
	const returned = await addQaLabel(run, request);

	expect(github.addLabel).not.toHaveBeenCalled();
	expect(actions).toEqual([
		{ kind: 'label', issue: 5, label: 'retest', reason: 'retest', by: 'U2' }
	]);
	expect(warnings).toEqual([]);
	expect(returned).toBeUndefined();
	record(
		'dry-run-records-action-without-writing',
		'a dry run with no existing labels records the action and writes nothing',
		{ request, labels: [], dryRun: true },
		{ returned, github, actions, warnings }
	);
});

test('Warns when the number is not an issue', async () => {
	const { run, github, actions, warnings } = fakeRun(async () => undefined);
	const request: QaLabelRequest = { issue: 12, label: 'QA: Ana', reason: 'approval', by: 'U1' };
	const returned = await addQaLabel(run, request);

	expect(warnings).toEqual(['#12 is not an issue; "QA: Ana" was not added.']);
	expect(github.addLabel).not.toHaveBeenCalled();
	expect(actions).toEqual([]);
	expect(returned).toBeUndefined();
	record(
		'warns-when-number-is-not-an-issue',
		'a number with no issue record adds a warning and writes and records nothing',
		{ request, labels: 'undefined', dryRun: false },
		{ returned, github, actions, warnings }
	);
});
