import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { SlackRequestError } from '../../src/adapters/agents-providers/slack-adapter/SlackRequestError';

const unitId = 'adapter.agents-providers-slack-adapter-slack-request-error';

function record(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases(
		{
			unitId,
			symbol: 'SlackRequestError',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name, input, output }]
	);
}

test('Constructor sets code and Error message to the failure code with retryAfterMs undefined when omitted', () => {
	const err = new SlackRequestError('provider-refused');
	expect(err instanceof Error).toBe(true);
	expect(err instanceof SlackRequestError).toBe(true);
	expect(err.code).toBe('provider-refused');
	expect(err.message).toBe('provider-refused');
	expect(err.name).toBe('Error');
	expect(err.retryAfterMs).toBeUndefined();
	record(
		'sets-code-and-message-without-retry-after',
		'construct SlackRequestError without retryAfterMs',
		{ code: 'provider-refused' },
		{
			code: err.code,
			message: err.message,
			name: err.name,
			retryAfterMs: err.retryAfterMs ?? null
		}
	);
});

test('Constructor preserves optional retryAfterMs alongside code and message', () => {
	const err = new SlackRequestError('rate-limited', 4500);
	expect(err instanceof Error).toBe(true);
	expect(err instanceof SlackRequestError).toBe(true);
	expect(err.code).toBe('rate-limited');
	expect(err.message).toBe('rate-limited');
	expect(err.retryAfterMs).toBe(4500);
	record(
		'preserves-optional-retry-after-ms',
		'construct SlackRequestError with retryAfterMs',
		{ code: 'rate-limited', retryAfterMs: 4500 },
		{
			code: err.code,
			message: err.message,
			name: err.name,
			retryAfterMs: err.retryAfterMs
		}
	);
});
