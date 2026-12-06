import { test, vi } from 'vitest';
import { slackWhoAmI } from '../../src/workflows/agents-providers/run-x-digest-send/slackWhoAmI';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const rejection = 'Slack did not accept auth.test for that token.';
const authUrl = 'https://slack.com/api/auth.test';

function mockFetch(run: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) {
	return Object.assign(vi.fn(run), { preconnect() {} });
}

function describeFailure(error: unknown): { name: string; message: string } | { value: string } {
	return error instanceof Error
		? { name: error.name, message: error.message }
		: { value: String(error) };
}

test("Returns the bot's ids from auth.test", async () => {
	const reply = { ok: true, team_id: 'T1', bot_id: 'B1', user_id: 'U1' };
	const request = mockFetch(async () => new Response(JSON.stringify(reply)));
	const result = await slackWhoAmI('test-token', request);
	expect(result).toEqual({ workspaceId: 'T1', botId: 'B1', botUserId: 'U1' });
	expect(request).toHaveBeenCalledTimes(1);
	const [url, init] = request.mock.calls[0] ?? [];
	expect(url).toBe(authUrl);
	expect(init?.method).toBe('POST');
	expect(init?.redirect).toBe('error');
	expect(init?.headers).toMatchObject({ authorization: 'Bearer test-token' });
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-send-slack-who-am-i',
			symbol: 'slackWhoAmI',
			state: 'returns-bot-ids-from-auth-test',
			evidence: 'examples-cases',
			file: 'returns-bot-ids-from-auth-test.json'
		},
		[
			{
				name: 'ok auth.test reply yields the workspace, bot and bot user ids',
				input: { token: 'test-token', reply },
				output: result
			},
			{
				name: 'auth.test request targets POST with bearer authorization and redirect error',
				input: { url: authUrl, method: 'POST', redirect: 'error' },
				output: { url, method: init?.method, redirect: init?.redirect }
			}
		]
	);
});

test('Rejects a reply Slack did not accept', async () => {
	const reply = { ok: false, error: 'invalid_auth' };
	const request = mockFetch(async () => new Response(JSON.stringify(reply)));
	const pending = slackWhoAmI('test-token', request);
	const failure = await pending.then(
		() => undefined,
		(error: unknown) => error
	);
	expect(failure).toBeInstanceOf(ExpectedCliError);
	expect(failure).toMatchObject({ message: rejection });
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-send-slack-who-am-i',
			symbol: 'slackWhoAmI',
			state: 'rejects-a-not-ok-reply',
			evidence: 'examples-cases',
			file: 'rejects-a-not-ok-reply.json'
		},
		[
			{
				name: 'ok false reply from auth.test is rejected as not accepted',
				input: { token: 'test-token', reply },
				error: describeFailure(failure)
			}
		]
	);
});

test('Rejects with the same message when the request fails', async () => {
	const request = mockFetch(async () => {
		throw new Error('offline');
	});
	const pending = slackWhoAmI('test-token', request);
	const failure = await pending.then(
		() => undefined,
		(error: unknown) => error
	);
	expect(failure).toBeInstanceOf(ExpectedCliError);
	expect(failure).toMatchObject({ message: rejection });
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-send-slack-who-am-i',
			symbol: 'slackWhoAmI',
			state: 'rejects-when-request-fails',
			evidence: 'examples-cases',
			file: 'rejects-when-request-fails.json'
		},
		[
			{
				name: 'network failure during auth.test is rejected as not accepted',
				input: { token: 'test-token', requestError: 'offline' },
				error: describeFailure(failure)
			}
		]
	);
});
