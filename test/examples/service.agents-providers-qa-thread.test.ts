import { test, vi } from 'vitest';
import type { QaTask } from '../../src/core/agents-providers/qaThread.types';
import { GitHubAppAdapter } from '../../src/adapters/agents-providers/GitHubAppAdapter';
import { QaLedgerRepository } from '../../src/repositories/agents-providers/QaLedgerRepository';
import { QaEligibilityService } from '../../src/services/agents-providers/QaEligibilityService';
import { QaThreadService } from '../../src/services/agents-providers/QaThreadService';
import {
	qaParentText,
	qaStepsText
} from '../../src/services/agents-providers/qa-thread-service/qaThreadText';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const task: QaTask = {
	issue: 5,
	title: 'Logo saves',
	issueUrl: 'https://github.com/o/r/issues/5',
	fixPr: 9,
	fixPrUrl: 'https://github.com/o/r/pull/9',
	mergeSha: 'abc1234def',
	instructions: 'Retest it',
	instructionsSource: 'retest-comment'
};
const steps = [{ action: 'Open settings', expected: 'The logo field shows' }];
const event = { eventId: 'e1', issue: 5 };
function fixture(eligible = true, reserve: 'new' | 'duplicate' = 'new') {
	const github = new GitHubAppAdapter({
		appId: 'test-app',
		installationId: 'test-installation',
		owner: 'o',
		repo: 'r',
		key: { withKey: vi.fn().mockRejectedValue(new Error('Unexpected QA key access')) }
	});
	const eligibility = new QaEligibilityService(github, 'needs testing on staging', 'staging');
	const response: Awaited<ReturnType<QaEligibilityService['evaluate']>> = eligible
		? { eligible: true, task }
		: { eligible: false, reason: 'label-missing' };
	const evaluate = vi.spyOn(eligibility, 'evaluate').mockResolvedValue(response);
	const ledger = new QaLedgerRepository('/tmp/qa-thread-example-unopened.jsonl');
	const reserveLabel = vi.spyOn(ledger, 'reserve').mockResolvedValue(reserve);
	const recordPost = vi.spyOn(ledger, 'recordPost').mockResolvedValue(undefined);
	const ports = {
		writeSteps: vi.fn(async () => steps),
		record: vi.fn(async () => '/tmp/v.mp4'),
		post: vi.fn(async () => ({ channelId: 'C1', parentTs: '1.2' })),
		linkBack: vi.fn(async () => undefined)
	};
	const service = new QaThreadService(eligibility, ledger, ports, {
		stagingUrl: 'https://s.test',
		stagingBranch: 'staging'
	});
	const ledgerMocks = { reserve: reserveLabel, recordPost };
	return { service, eligibility: { evaluate }, ledger: ledgerMocks, ports };
}

const metadata = (state: string) => ({
	unitId: 'service.agents-providers-qa-thread',
	symbol: 'QaThreadService',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});
const record = (state: string, input: unknown, output: unknown) =>
	recordExampleCases(metadata(state), [{ name: state, input, output }]);

test('An eligible label event writes steps, records, reserves, posts, records the post and links back', async () => {
	const { service, eligibility, ledger, ports } = fixture();
	const result = await service.handleLabel(event);
	const parent = qaParentText(task, 'https://s.test', 'staging');
	const formattedSteps = qaStepsText(steps);
	expect(result).toEqual({ status: 'posted', channelId: 'C1', parentTs: '1.2' });
	expect(eligibility.evaluate).toHaveBeenCalledWith(5, undefined);
	expect(ports.writeSteps).toHaveBeenCalledWith(task);
	expect(ports.record).toHaveBeenCalledWith(task, steps, undefined);
	expect(ledger.reserve).toHaveBeenCalledWith('e1', 5);
	expect(ports.post).toHaveBeenCalledWith({
		parent,
		steps: formattedSteps,
		videoPath: '/tmp/v.mp4'
	});
	expect(ledger.recordPost).toHaveBeenCalledWith('e1', 5, 'C1', '1.2');
	expect(ports.linkBack).toHaveBeenCalledWith(task, 'slack:C1/1.2');
	const order = [
		eligibility.evaluate.mock.invocationCallOrder[0],
		ports.writeSteps.mock.invocationCallOrder[0],
		ports.record.mock.invocationCallOrder[0],
		ledger.reserve.mock.invocationCallOrder[0],
		ports.post.mock.invocationCallOrder[0],
		ledger.recordPost.mock.invocationCallOrder[0],
		ports.linkBack.mock.invocationCallOrder[0]
	];
	expect(order).toEqual([...order].sort((a, b) => a - b));
	record(
		'posts-one-thread-and-records-it',
		{ event, task, steps, stagingUrl: 'https://s.test', stagingBranch: 'staging' },
		result
	);
});
test('An ineligible issue is skipped with the eligibility reason and nothing else runs', async () => {
	const { service, ledger, ports } = fixture(false);
	const result = await service.handleLabel(event);
	expect(result).toEqual({ status: 'skipped', reason: 'label-missing' });
	expect(ports.writeSteps).not.toHaveBeenCalled();
	expect(ports.record).not.toHaveBeenCalled();
	expect(ports.post).not.toHaveBeenCalled();
	expect(ports.linkBack).not.toHaveBeenCalled();
	expect(ledger.reserve).not.toHaveBeenCalled();
	expect(ledger.recordPost).not.toHaveBeenCalled();
	record(
		'skips-when-issue-not-eligible',
		{ event, eligible: false, reason: 'label-missing' },
		result
	);
});
test('No runbook steps skips before recording or reserving', async () => {
	const { service, ledger, ports } = fixture();
	ports.writeSteps.mockResolvedValue([]);
	const result = await service.handleLabel(event);
	expect(result).toEqual({ status: 'skipped', reason: 'no-runbook-steps' });
	expect(ports.record).not.toHaveBeenCalled();
	expect(ledger.reserve).not.toHaveBeenCalled();
	expect(ports.post).not.toHaveBeenCalled();
	record('skips-when-runbook-is-empty', { event, task, steps: [] }, result);
});
test('A duplicate reservation skips posting', async () => {
	const { service, ledger, ports } = fixture(true, 'duplicate');
	const result = await service.handleLabel(event);
	expect(result).toEqual({ status: 'skipped', reason: 'duplicate' });
	expect(ledger.reserve).toHaveBeenCalledWith('e1', 5);
	expect(ports.record).toHaveBeenCalledOnce();
	expect(ports.post).not.toHaveBeenCalled();
	expect(ledger.recordPost).not.toHaveBeenCalled();
	expect(ports.linkBack).not.toHaveBeenCalled();
	record(
		'skips-duplicate-label-event-after-reservation-check',
		{ event, task, steps, reservation: 'duplicate' },
		result
	);
});
test('A failed post or failed ledger write after reserving returns unknown and does not link back', async () => {
	const postFailure = fixture();
	postFailure.ports.post.mockRejectedValue(new Error('boom'));
	const afterPostFailure = await postFailure.service.handleLabel(event);
	expect(afterPostFailure).toEqual({ status: 'unknown', reason: 'post-failed-after-reservation' });
	expect(postFailure.ledger.reserve).toHaveBeenCalledOnce();
	expect(postFailure.ledger.recordPost).not.toHaveBeenCalled();
	expect(postFailure.ports.linkBack).not.toHaveBeenCalled();
	const ledgerFailure = fixture();
	ledgerFailure.ledger.recordPost.mockRejectedValue(new Error('disk'));
	const afterLedgerFailure = await ledgerFailure.service.handleLabel(event);
	expect(afterLedgerFailure).toEqual({
		status: 'unknown',
		reason: 'post-failed-after-reservation'
	});
	expect(ledgerFailure.ports.linkBack).not.toHaveBeenCalled();
	recordExampleCases(metadata('post-failure-after-reservation-is-unknown'), [
		{
			name: 'post rejection leaves delivery unknown',
			input: { event, failure: 'boom' },
			output: afterPostFailure
		},
		{
			name: 'ledger rejection leaves delivery unknown',
			input: { event, failure: 'disk' },
			output: afterLedgerFailure
		}
	]);
});
test('A failing link back does not undo a posted thread', async () => {
	const { service, ledger, ports } = fixture();
	ports.linkBack.mockRejectedValue(new Error('github down'));
	const result = await service.handleLabel(event);
	expect(result).toEqual({
		status: 'posted',
		channelId: 'C1',
		parentTs: '1.2',
		linkBackFailed: true
	});
	expect(ledger.recordPost).toHaveBeenCalledWith('e1', 5, 'C1', '1.2');
	record('link-back-failure-is-ignored', { event, task, linkBackFailure: 'github down' }, result);
});
test('Errors from evaluation, step writing or recording are not swallowed and reserve nothing', async () => {
	const failures: Array<{ name: string; setup: (f: ReturnType<typeof fixture>) => void }> = [
		{ name: 'evaluation', setup: (f) => f.eligibility.evaluate.mockRejectedValue(new Error('x')) },
		{ name: 'step writing', setup: (f) => f.ports.writeSteps.mockRejectedValue(new Error('x')) },
		{ name: 'recording', setup: (f) => f.ports.record.mockRejectedValue(new Error('x')) }
	];
	const cases: Array<{
		name: string;
		input: { event: typeof event; failure: string };
		error: { name: string; message: string };
	}> = [];
	for (const failure of failures) {
		const f = fixture();
		failure.setup(f);
		await expect(f.service.handleLabel(event)).rejects.toThrow('x');
		expect(f.ledger.reserve).not.toHaveBeenCalled();
		cases.push({
			name: `propagates ${failure.name} error`,
			input: { event, failure: failure.name },
			error: { name: 'Error', message: 'x' }
		});
	}
	recordExampleCases(metadata('errors-before-reservation-propagate'), cases);
});
