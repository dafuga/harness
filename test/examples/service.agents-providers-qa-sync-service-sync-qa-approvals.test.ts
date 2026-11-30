import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { syncQaApprovals } from '../../src/services/agents-providers/qa-sync-service/syncQaApprovals';
import type { QaRun } from '../../src/services/agents-providers/qa-sync-service/qaRun.types';
import type { QaSlackMessage, QaThreadState } from '../../src/core/agents-providers/qaSync.types';

const UNIT = 'service.agents-providers-qa-sync-service-sync-qa-approvals';
const SYMBOL = 'syncQaApprovals';

function makeRun(addLabel: (...args: unknown[]) => Promise<void> = async () => {}) {
	const github = { labels: vi.fn(async () => [] as string[]), addLabel: vi.fn(addLabel) };
	const config = {
		approval: { reactions: ['white_check_mark'], label: 'QA: {name}' },
		testers: [
			{ slackUser: 'U1', name: 'Ann' },
			{ slackUser: 'U2', name: 'Bo' }
		]
	};
	const run = {
		config,
		ports: { github },
		report: { dryRun: false, actions: [], warnings: [] }
	} as unknown as QaRun;
	const thread = { issue: 5, approved: [] as string[] } as QaThreadState;
	return { run, github, thread };
}

function mark(...users: string[]) {
	return { name: 'white_check_mark', count: users.length, users };
}

test('A tester check mark adds that tester label once and remembers it', async () => {
	const { run, github, thread } = makeRun();
	const parent = { reactions: [mark('U1', 'UOTHER')] } as QaSlackMessage;
	await syncQaApprovals(run, thread, parent);

	expect(github.addLabel).toHaveBeenCalledTimes(1);
	expect(github.addLabel).toHaveBeenCalledWith(5, 'QA: Ann');
	expect(run.report.actions).toEqual([
		{ kind: 'label', issue: 5, label: 'QA: Ann', reason: 'approval', by: 'U1' }
	]);
	expect(thread.approved).toEqual(['U1']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'applies-tester-mark',
			evidence: 'examples-cases',
			file: 'applies-tester-mark.json'
		},
		[
			{
				name: 'tester U1 check mark adds the Ann label once',
				input: parent,
				output: { label: 'QA: Ann', approved: thread.approved }
			}
		]
	);
});

test('An applied mark is not re-applied even if the label was removed', async () => {
	const { run, github, thread } = makeRun();
	thread.approved = ['U1'];
	const parent = { reactions: [mark('U1')] } as QaSlackMessage;
	await syncQaApprovals(run, thread, parent);

	expect(github.labels).not.toHaveBeenCalled();
	expect(github.addLabel).not.toHaveBeenCalled();
	expect(thread.approved).toEqual(['U1']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'already-applied-not-repeated',
			evidence: 'examples-cases',
			file: 'already-applied-not-repeated.json'
		},
		[
			{
				name: 'approved U1 with the mark still present adds nothing',
				input: parent,
				output: { approved: thread.approved }
			}
		]
	);
});

test('Removing the mark forgets the approval so it can be applied again', async () => {
	const { run, github, thread } = makeRun();
	thread.approved = ['U1'];
	await syncQaApprovals(run, thread, {} as QaSlackMessage);

	expect(thread.approved).toEqual([]);
	expect(github.addLabel).not.toHaveBeenCalled();
	const parent = { reactions: [mark('U1')] } as QaSlackMessage;
	await syncQaApprovals(run, thread, parent);

	expect(github.addLabel).toHaveBeenCalledWith(5, 'QA: Ann');
	expect(thread.approved).toEqual(['U1']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'unmark-forgets',
			evidence: 'examples-cases',
			file: 'unmark-forgets.json'
		},
		[
			{
				name: 'mark removed clears approval and adds no label',
				input: {},
				output: { approved: [] }
			},
			{
				name: 'mark added again adds the Ann label',
				input: parent,
				output: { label: 'QA: Ann', approved: thread.approved }
			}
		]
	);
});

test('Unconfigured reactions and non-testers do nothing', async () => {
	const { run, github, thread } = makeRun();
	const parent = {
		reactions: [{ name: 'eyes', count: 1, users: ['U1'] }, mark('UOTHER')]
	} as QaSlackMessage;
	await syncQaApprovals(run, thread, parent);

	expect(github.addLabel).not.toHaveBeenCalled();
	expect(thread.approved).toEqual([]);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'other-reactions-ignored',
			evidence: 'examples-cases',
			file: 'other-reactions-ignored.json'
		},
		[
			{
				name: 'eyes reaction and a non-tester check mark add nothing',
				input: parent,
				output: { approved: thread.approved }
			}
		]
	);
});

test('A truncated reaction list warns, keeps old approvals and still applies visible marks', async () => {
	const { run, github, thread } = makeRun();
	thread.approved = ['U1'];
	const parent = {
		reactions: [{ name: 'white_check_mark', count: 50, users: ['U2'] }]
	} as QaSlackMessage;
	await syncQaApprovals(run, thread, parent);

	expect(run.report.warnings).toEqual(['#5: Slack truncated a reaction list.']);
	expect(github.addLabel).toHaveBeenCalledTimes(1);
	expect(github.addLabel).toHaveBeenCalledWith(5, 'QA: Bo');
	expect(thread.approved).toEqual(['U1', 'U2']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'truncated-list',
			evidence: 'examples-cases',
			file: 'truncated-list.json'
		},
		[
			{
				name: 'truncated list keeps U1 and applies the visible U2 mark',
				input: parent,
				output: {
					warnings: run.report.warnings,
					label: 'QA: Bo',
					approved: thread.approved
				}
			}
		]
	);
});

test('A failed label write is not remembered', async () => {
	const { run, thread } = makeRun(async () => {
		throw new Error('denied');
	});
	const parent = { reactions: [mark('U1')] } as QaSlackMessage;
	let error: unknown;
	try {
		await syncQaApprovals(run, thread, parent);
	} catch (caught) {
		error = caught;
	}

	expect((error as Error).message).toBe('denied');
	expect(thread.approved).toEqual([]);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'failed-write-not-remembered',
			evidence: 'examples-cases',
			file: 'failed-write-not-remembered.json'
		},
		[
			{
				name: 'denied label write rejects and leaves approval unset',
				input: parent,
				error: (error as Error).message
			}
		]
	);
});
