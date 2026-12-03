import { test, vi, beforeEach } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { deliverNeedsYou } from '../../src/services/projects-sessions/tracker-web-push-service/deliverNeedsYou';
import {
	sendWebPush,
	reportPushDelivery
} from '../../src/services/projects-sessions/tracker-web-push-service/webPushTransport';
import type { Attempt } from './service.projects-sessions-tracker-web-push-service-deliver-needs-you.test.types';

vi.mock('../../src/services/projects-sessions/tracker-web-push-service/webPushTransport', () => ({
	sendWebPush: vi.fn(),
	reportPushDelivery: vi.fn(async () => {})
}));

const unitId = 'service.projects-sessions-tracker-web-push-service-deliver-needs-you';
const symbol = 'deliverNeedsYou';
const now = 1000000;
const config = {} as never;

function makeView() {
	return {
		quiet: { enabled: false, start: '22:00', end: '08:00' },
		subscriptions: [
			{ endpoint: 'e1', keys: {} },
			{ endpoint: 'e2', keys: {} },
			{ endpoint: 'e3', keys: {} }
		]
	};
}

function makeAttempt(overrides: Record<string, unknown> = {}): Attempt {
	return {
		view: makeView(),
		asks: [{ itemId: 'i1', project: 'harbor', question: 'Go?' }],
		keys: ['k1'],
		state: {
			sent: ['old'],
			lastSentAt: 5,
			holdUntil: null,
			failures: 2,
			lastError: 'x'
		},
		...overrides
	} as Attempt;
}

/** Answers each browser's send by its endpoint, so one test can mix outcomes. */
function answerByEndpoint(answers: Record<string, string>) {
	vi.mocked(sendWebPush).mockImplementation(async (_config, _ports, delivery) => {
		return answers[delivery.target.endpoint] as never;
	});
}

function record(state: string, input: unknown, output: unknown) {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: state, input, output }
	]);
}

beforeEach(() => {
	vi.mocked(sendWebPush).mockReset();
	vi.mocked(reportPushDelivery).mockReset();
	vi.mocked(reportPushDelivery).mockImplementation(async () => {});
});

test('any delivery records the keys as sent', async () => {
	answerByEndpoint({ e1: 'delivered', e2: 'gone', e3: 'failed' });
	const ports = { fetch: vi.fn(), now };
	const attempt = makeAttempt();
	const result = await deliverNeedsYou(config, ports, attempt);
	const expected = { sent: ['k1'], lastSentAt: now, holdUntil: null, failures: 0, lastError: null };
	expect(result).toEqual(expected);
	expect(reportPushDelivery).toHaveBeenCalledTimes(1);
	expect(reportPushDelivery).toHaveBeenCalledWith(config, ports, {
		delivered: ['e1'],
		gone: ['e2']
	});
	expect(sendWebPush).toHaveBeenCalledTimes(3);
	expect(sendWebPush).toHaveBeenNthCalledWith(1, config, ports, {
		target: attempt.view.subscriptions[0],
		message: { title: 'harbor needs you', body: 'Go?', needs: 'i1' }
	});
	record('delivered', attempt, result);
});

test('a given message replaces the summary', async () => {
	answerByEndpoint({ e1: 'delivered', e2: 'delivered', e3: 'delivered' });
	const ports = { fetch: vi.fn(), now };
	const message = { title: 'T', body: 'B', needs: 'all' };
	const attempt = makeAttempt({ message, asks: [] });
	const result = await deliverNeedsYou(config, ports, attempt);
	expect(result).toEqual({
		sent: ['k1'],
		lastSentAt: now,
		holdUntil: null,
		failures: 0,
		lastError: null
	});
	expect(sendWebPush).toHaveBeenCalledTimes(3);
	for (const call of vi.mocked(sendWebPush).mock.calls) {
		expect(call[2].message).toEqual(message);
	}
	record('custom-message', attempt, result);
});

test('failures with no delivery back off', async () => {
	answerByEndpoint({ e1: 'failed', e2: 'failed', e3: 'failed' });
	const ports = { fetch: vi.fn(), now };
	const attempt = makeAttempt();
	const result = await deliverNeedsYou(config, ports, attempt);
	expect(result).toEqual({
		...attempt.state,
		failures: 3,
		holdUntil: now + 240000,
		lastError: 'No push service accepted the message'
	});
	expect(reportPushDelivery).not.toHaveBeenCalled();
	record('all-failed', attempt, result);
});

test('only expired subscriptions report them and look again in a minute', async () => {
	answerByEndpoint({ e1: 'gone', e2: 'gone', e3: 'gone' });
	const ports = { fetch: vi.fn(), now };
	const attempt = makeAttempt();
	const result = await deliverNeedsYou(config, ports, attempt);
	expect(result).toEqual({
		...attempt.state,
		holdUntil: now + 60000,
		failures: 0,
		lastError: null
	});
	expect(reportPushDelivery).toHaveBeenCalledWith(config, ports, {
		delivered: [],
		gone: ['e1', 'e2', 'e3']
	});
	record('all-gone', attempt, result);
});

test('no subscription holds for one minute', async () => {
	const ports = { fetch: vi.fn(), now };
	const attempt = makeAttempt({ view: { ...makeView(), subscriptions: [] } });
	const result = await deliverNeedsYou(config, ports, attempt);
	expect(result).toEqual({
		...attempt.state,
		holdUntil: now + 60000,
		failures: 0,
		lastError: null
	});
	expect(sendWebPush).not.toHaveBeenCalled();
	expect(reportPushDelivery).not.toHaveBeenCalled();
	record('no-subscribers', attempt, result);
});

test('a failed report does not change the outcome', async () => {
	answerByEndpoint({ e1: 'delivered', e2: 'delivered', e3: 'delivered' });
	vi.mocked(reportPushDelivery).mockRejectedValue(new Error('hub'));
	const ports = { fetch: vi.fn(), now };
	const attempt = makeAttempt();
	const result = await deliverNeedsYou(config, ports, attempt);
	expect(result.sent).toEqual(['k1']);
	expect(result.lastSentAt).toBe(now);
	record('report-failure-ignored', attempt, result);
});
