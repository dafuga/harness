import { test, vi } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { slackWhoAmI } from '../../src/workflows/agents-providers/run-x-digest-send/slackWhoAmI';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const unitId = 'workflow.agents-providers-run-x-digest-send-slack-who-am-i';
const symbol = 'slackWhoAmI';
const token = 'xoxb-test-only';
const fixedMessage = 'Slack did not accept auth.test for that token.';

async function rejectionOf(run: Promise<unknown>) {
	return run.then(
		() => undefined,
		(caught: unknown) => caught
	);
}

function describeError(caught: unknown) {
	const error = caught instanceof Error ? caught : undefined;
	return { name: error?.name, message: error?.message };
}

test('Returns only the three ids and calls auth.test safely', async () => {
	const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
		Response.json({ ok: true, team_id: 'T1', bot_id: 'B1', user_id: 'U1', url: 'x' })
	);
	const output = await slackWhoAmI(token, request as unknown as typeof fetch);
	expect(output).toEqual({ workspaceId: 'T1', botId: 'B1', botUserId: 'U1' });
	expect(request).toHaveBeenCalledWith(
		'https://slack.com/api/auth.test',
		expect.objectContaining({
			method: 'POST',
			redirect: 'error',
			headers: { authorization: 'Bearer xoxb-test-only' },
			signal: expect.any(AbortSignal)
		})
	);
	const [url, init] = request.mock.calls[0] ?? [];
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'ids',
			evidence: 'examples-cases',
			file: 'ids.json'
		},
		[
			{
				name: 'auth.test reply yields only the three non-secret ids',
				input: { token, reply: { ok: true, team_id: 'T1', bot_id: 'B1', user_id: 'U1' } },
				output: { result: output, request: { url, method: init?.method, redirect: init?.redirect } }
			}
		]
	);
});

test('A refusal or incomplete reply throws a fixed error', async () => {
	const refusal = vi.fn(async () => Response.json({ ok: false }));
	const incomplete = vi.fn(async () => Response.json({ ok: true, team_id: 'T1' }));
	const refusalError = await rejectionOf(slackWhoAmI(token, refusal as unknown as typeof fetch));
	const incompleteError = await rejectionOf(
		slackWhoAmI(token, incomplete as unknown as typeof fetch)
	);
	expect(refusalError).toBeInstanceOf(ExpectedCliError);
	expect(incompleteError).toBeInstanceOf(ExpectedCliError);
	expect(describeError(refusalError)).toEqual({ name: 'ExpectedCliError', message: fixedMessage });
	expect(describeError(incompleteError)).toEqual({
		name: 'ExpectedCliError',
		message: fixedMessage
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'refused',
			evidence: 'examples-cases',
			file: 'refused.json'
		},
		[
			{
				name: 'ok:false reply is refused',
				input: { token, reply: { ok: false } },
				error: describeError(refusalError)
			},
			{
				name: 'ok:true reply without user_id and bot_id is refused',
				input: { token, reply: { ok: true, team_id: 'T1' } },
				error: describeError(incompleteError)
			}
		]
	);
});

test('Network and non-JSON failures give the same error', async () => {
	const network = vi.fn(async () => {
		throw new Error('xoxb-test-only');
	});
	const nonJson = vi.fn(async () => new Response('nope'));
	const networkError = await rejectionOf(slackWhoAmI(token, network as unknown as typeof fetch));
	const nonJsonError = await rejectionOf(slackWhoAmI(token, nonJson as unknown as typeof fetch));
	expect(networkError).toBeInstanceOf(ExpectedCliError);
	expect(nonJsonError).toBeInstanceOf(ExpectedCliError);
	expect(describeError(networkError).message).toBe(fixedMessage);
	expect(describeError(nonJsonError).message).toBe(fixedMessage);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'transport-failure',
			evidence: 'examples-cases',
			file: 'transport-failure.json'
		},
		[
			{
				name: 'fetch rejects with an error that must not leak the token',
				input: { token, rejectedWith: 'xoxb-test-only' },
				error: describeError(networkError)
			},
			{
				name: 'fetch resolves with a non-JSON body',
				input: { token, body: 'nope' },
				error: describeError(nonJsonError)
			}
		]
	);
});
