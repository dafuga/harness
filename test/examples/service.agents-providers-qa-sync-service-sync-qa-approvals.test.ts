import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { syncQaApprovals } from '../../src/services/agents-providers/qa-sync-service/syncQaApprovals';
import type { QaRun } from '../../src/services/agents-providers/qa-sync-service/qaRun.types';
import type {
	QaIssueLabels,
	QaSlackMessage,
	QaSyncReport,
	QaThreadState
} from '../../src/core/agents-providers/qaSync.types';

const UNIT_ID = 'service.agents-providers-qa-sync-service-sync-qa-approvals';

const approval = { reactions: ['white_check_mark'], label: 'QA approved: {name}' };
const testers = [
	{ slackUser: 'U1', name: 'Ana' },
	{ slackUser: 'U2', name: 'Bo' }
];

function makeGithub() {
	return { labels: vi.fn(async () => []), addLabel: vi.fn(async () => {}) };
}

function makeReport(): QaSyncReport {
	return { dryRun: false, threads: 0, actions: [], warnings: [], errors: [] };
}

function makeThread(approved: string[]): QaThreadState {
	return { channel: 'C1', parentTs: '1.1', issue: 7, cursor: '0', approved };
}

function makeParent(reactions: NonNullable<QaSlackMessage['reactions']>): QaSlackMessage {
	return { ts: '1.1', text: '', reactions };
}

function fakeRun(report: QaSyncReport, github: QaIssueLabels): QaRun {
	return { config: { approval, testers }, ports: { github }, report } as QaRun;
}

function observed(
	thread: QaThreadState,
	github: ReturnType<typeof makeGithub>,
	report: QaSyncReport
) {
	return {
		returnValuePresent: false,
		approved: thread.approved,
		lookups: github.labels.mock.calls,
		labels: github.addLabel.mock.calls,
		warnings: report.warnings
	};
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'syncQaApprovals',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('Labels a new approval and forgets a removed check mark', async () => {
	const github = makeGithub();
	const report = makeReport();
	const thread = makeThread(['U2']);
	const parent = makeParent([{ name: 'white_check_mark', count: 1, users: ['U1'] }]);
	const input = { approval, thread: makeThread(['U2']), parent };

	const result = await syncQaApprovals(fakeRun(report, github), thread, parent);

	expect(result).toBeUndefined();
	expect(github.addLabel).toHaveBeenCalledTimes(1);
	expect(github.addLabel).toHaveBeenCalledWith(7, 'QA approved: Ana');
	expect(thread.approved).toEqual(['U1']);
	record('labels-new-approval-and-drops-removed-mark', [
		{
			name: 'U1 marks the parent and U2 mark is removed',
			input,
			output: observed(thread, github, report)
		}
	]);
});

test('Keeps earlier approvals and warns when Slack truncates a reaction list', async () => {
	const github = makeGithub();
	const report = makeReport();
	const thread = makeThread(['U2']);
	const parent = makeParent([{ name: 'white_check_mark', count: 3, users: ['U1'] }]);
	const input = { approval, thread: makeThread(['U2']), parent };

	const result = await syncQaApprovals(fakeRun(report, github), thread, parent);

	expect(result).toBeUndefined();
	expect(report.warnings).toEqual(['#7: Slack truncated a reaction list.']);
	expect(github.addLabel).toHaveBeenCalledWith(7, 'QA approved: Ana');
	expect(thread.approved).toEqual(['U2', 'U1']);
	record('keeps-approvals-when-reaction-list-truncated', [
		{
			name: 'count exceeds the listed users so earlier approvals stay',
			input,
			output: observed(thread, github, report)
		}
	]);
});

test('Does not label again for a tester already approved', async () => {
	const github = makeGithub();
	const report = makeReport();
	const thread = makeThread(['U1']);
	const parent = makeParent([{ name: 'white_check_mark', count: 1, users: ['U1'] }]);
	const input = { approval, thread: makeThread(['U1']), parent };

	const result = await syncQaApprovals(fakeRun(report, github), thread, parent);

	expect(result).toBeUndefined();
	expect(github.labels).not.toHaveBeenCalled();
	expect(github.addLabel).not.toHaveBeenCalled();
	expect(thread.approved).toEqual(['U1']);
	record('does-not-relabel-already-approved-tester', [
		{
			name: 'U1 check mark is still present and already recorded',
			input,
			output: observed(thread, github, report)
		}
	]);
});

test('Ignores reactions that are not approval marks', async () => {
	const github = makeGithub();
	const report = makeReport();
	const thread = makeThread([]);
	const parent = makeParent([{ name: 'eyes', count: 1, users: ['U1'] }]);
	const input = { approval, thread: makeThread([]), parent };

	const result = await syncQaApprovals(fakeRun(report, github), thread, parent);

	expect(result).toBeUndefined();
	expect(github.addLabel).not.toHaveBeenCalled();
	expect(thread.approved).toEqual([]);
	record('ignores-unconfigured-reactions', [
		{
			name: 'an eyes reaction from a tester is not an approval',
			input,
			output: observed(thread, github, report)
		}
	]);
});
