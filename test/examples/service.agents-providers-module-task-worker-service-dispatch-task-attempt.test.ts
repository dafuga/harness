import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { dispatchTaskAttempt } from '../../src/services/agents-providers/module-task-worker-service/dispatchTaskAttempt';
import type {
	TaskExecution,
	TaskRunInput,
	TaskRunner
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';

const unitId = 'service.agents-providers-module-task-worker-service-dispatch-task-attempt';
const source = 'https://platform.claude.com/docs/en/about-claude/pricing';
const reportedCost = {
	rateCard: 'standard-global-2026-11-19',
	source,
	usd: 0.5,
	minimumUsd: 0.5,
	maximumUsd: 0.5,
	basis: 'cli-reported',
	note: 'CLI-reported API-equivalent cost.'
};
const incompleteCost = {
	rateCard: 'standard-global-2026-11-19',
	source,
	usd: null,
	minimumUsd: null,
	maximumUsd: null,
	basis: 'unavailable',
	note: 'Incomplete token usage.'
};
const usage = {
	inputTokens: 10,
	outputTokens: 1,
	cacheReadTokens: null,
	cacheWriteTokens: null,
	reportedCostUsd: 0.5
};
const selection = {
	provider: 'claude' as const,
	model: 'claude-sonnet-5-5',
	intelligence: 'medium'
};
const inputValue = { ...selection, cwd: '/w', prompt: 'p' };
const setup = (signal = new AbortController().signal) => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
	const input: TaskRunInput = { ...inputValue, signal };
	return { input, executions: [] as TaskExecution[] };
};
const example = { unitId, symbol: 'dispatchTaskAttempt', evidence: 'examples-cases' };
const record = (id: string, input: unknown, output: unknown) =>
	recordExampleCases({ ...example, state: id, file: `${id}.json` }, [{ name: id, input, output }]);
const rejectedRunner = (error: unknown): TaskRunner => ({
	run: vi.fn(async () => {
		throw error;
	})
});
const aborted = (reason?: unknown) => {
	const controller = new AbortController();
	controller.abort(reason);
	return controller.signal;
};
afterEach(() => vi.useRealTimers());

test('a successful run is recorded with usage, cost and times and the result drops its sessions', async () => {
	const { input, executions } = setup();
	const runner: TaskRunner = {
		run: vi.fn(async () => {
			vi.setSystemTime(new Date('2026-01-01T00:00:05.000Z'));
			return { ...selection, text: 'done', reportedModel: 'claude-haiku-5-5', usage, sessions: [] };
		})
	};
	const result = await dispatchTaskAttempt(runner, input, executions);
	expect(runner.run).toHaveBeenCalledOnce();
	expect(runner.run).toHaveBeenCalledWith(input);
	expect(result).toEqual({ ...selection, text: 'done', reportedModel: 'claude-haiku-5-5', usage });
	expect(executions).toEqual([
		{
			...selection,
			startedAt: '2026-01-01T00:00:00.000Z',
			reportedModel: 'claude-haiku-5-5',
			usage,
			sessions: [],
			apiCost: reportedCost,
			status: 'succeeded',
			finishedAt: '2026-01-01T00:00:05.000Z'
		}
	]);
	record(
		'success-records-execution-and-returns-result-without-sessions',
		{ input: inputValue },
		{ result, executions }
	);
});
test('with no reported model the requested model is priced and reportedModel is null', async () => {
	const { input, executions } = setup();
	const result = await dispatchTaskAttempt(
		{ run: vi.fn(async () => ({ ...selection, text: 'ok', reportedModel: null })) },
		input,
		executions
	);
	expect(executions[0]).toMatchObject({
		reportedModel: null,
		apiCost: incompleteCost,
		status: 'succeeded'
	});
	expect(executions[0].usage).toBeUndefined();
	record(
		'success-quotes-requested-model-when-none-reported',
		{ input: inputValue },
		{ result, executions }
	);
});
test('a rejected run is recorded as failed with provider-error and the same error is rethrown', async () => {
	const { input, executions } = setup();
	const boom = Object.assign(new Error('provider exploded'), {
		usage,
		reportedModel: 'claude-sonnet-5-5',
		sessions: []
	});
	const runner: TaskRunner = {
		run: vi.fn(async () => {
			vi.setSystemTime(new Date('2026-01-01T00:00:02.000Z'));
			throw boom;
		})
	};
	await expect(dispatchTaskAttempt(runner, input, executions)).rejects.toBe(boom);
	expect(executions).toEqual([
		{
			...selection,
			startedAt: '2026-01-01T00:00:00.000Z',
			reportedModel: boom.reportedModel,
			usage,
			sessions: [],
			apiCost: reportedCost,
			status: 'failed',
			failureCause: 'provider-error',
			finishedAt: '2026-01-01T00:00:02.000Z'
		}
	]);
	record(
		'failure-records-provider-error-and-rethrows',
		{ input: inputValue, rejection: 'provider exploded' },
		{ rejection: 'provider exploded', executions }
	);
});
test('an error flagged quotaRejected is recorded with failureCause quota', async () => {
	const { input, executions } = setup();
	const error = Object.assign(new Error('rate limited'), { quotaRejected: true });
	await expect(dispatchTaskAttempt(rejectedRunner(error), input, executions)).rejects.toBe(error);
	expect(executions[0]).toMatchObject({
		status: 'failed',
		failureCause: 'quota',
		reportedModel: null,
		apiCost: incompleteCost
	});
	expect(executions[0].usage).toBeUndefined();
	record(
		'quota-rejection-is-labelled-quota',
		{ input: inputValue, rejection: 'rate limited' },
		{ rejection: 'rate limited', executions }
	);
});
test('an aborted signal is recorded as cancelled, or timeout when the abort reason is a TimeoutError', async () => {
	const executions: TaskExecution[] = [];
	for (const [signal, error, cause] of [
		[aborted(), new Error('aborted'), 'cancelled'],
		[aborted(new DOMException('too slow', 'TimeoutError')), new Error('aborted'), 'timeout'],
		[aborted(), Object.assign(new Error('quota'), { quotaRejected: true }), 'cancelled']
	] as const) {
		const { input, executions: attempt } = setup(signal);
		await expect(dispatchTaskAttempt(rejectedRunner(error), input, attempt)).rejects.toBe(error);
		expect(attempt[0].failureCause).toBe(cause);
		executions.push(attempt[0]);
	}
	record(
		'aborted-signal-is-cancelled-or-timeout',
		{ input: inputValue, cases: ['abort', 'timeout', 'quota with abort'] },
		{ rejection: 'aborted', executions }
	);
});
test('a rejection with undefined or a string is recorded without crashing and rethrown unchanged', async () => {
	const { input, executions } = setup();
	for (const rejection of [undefined, 'plain failure']) {
		await expect(dispatchTaskAttempt(rejectedRunner(rejection), input, executions)).rejects.toBe(
			rejection
		);
		expect(executions.at(-1)?.status).toBe('failed');
	}
	expect(executions).toHaveLength(2);
	expect(executions[0]).toMatchObject({ failureCause: 'provider-error', reportedModel: null });
	record(
		'non-object-rejection-is-still-recorded',
		{ input: inputValue, rejections: ['undefined', 'plain failure'] },
		{ rejections: [{ present: false }, 'plain failure'], executions }
	);
});
