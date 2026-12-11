import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { slackWhoAmI } from '../../src/workflows/agents-providers/run-x-digest-send/slackWhoAmI';

const unitId = 'workflow.agents-providers-run-x-digest-send-slack-who-am-i';
const symbol = 'slackWhoAmI';
const refusal = 'Slack did not accept auth.test for that token.';

function fakeRequest(reply: () => Promise<Response>) {
	return vi.fn(reply) as never;
}

test('ids returns only the three ids and calls auth.test safely', async () => {
	const request = fakeRequest(async () =>
		Response.json({ ok: true, team_id: 'T1', bot_id: 'B1', user_id: 'U1', url: 'x' })
	);
	const result = await slackWhoAmI('xoxb-test-only', request);
	expect(result).toEqual({ workspaceId: 'T1', botId: 'B1', botUserId: 'U1' });
	expect(request).toHaveBeenCalledWith('https://slack.com/api/auth.test', {
		method: 'POST',
		redirect: 'error',
		headers: { authorization: 'Bearer xoxb-test-only' },
		signal: expect.any(AbortSignal)
	});
	recordExampleCases(
		{ unitId, symbol, state: 'ids', evidence: 'examples-cases', file: 'ids.json' },
		[{ name: 'auth.test returns ids', input: 'xoxb-test-only', output: result }]
	);
});

test('refused returns a fixed error for refusals and incomplete replies', async () => {
	const refused = fakeRequest(async () => Response.json({ ok: false }));
	const partial = fakeRequest(async () => Response.json({ ok: true, team_id: 'T1' }));
	const refusedError = await slackWhoAmI('xoxb-test-only', refused).catch(
		(caught: unknown) => caught
	);
	const partialError = await slackWhoAmI('xoxb-test-only', partial).catch(
		(caught: unknown) => caught
	);
	expect(refusedError).toMatchObject({ name: 'ExpectedCliError', message: refusal });
	expect(partialError).toMatchObject({ name: 'ExpectedCliError', message: refusal });
	recordExampleCases(
		{ unitId, symbol, state: 'refused', evidence: 'examples-cases', file: 'refused.json' },
		[
			{ name: 'ok false reply', input: 'xoxb-test-only', error: refusal },
			{ name: 'partial reply', input: 'xoxb-test-only', error: refusal }
		]
	);
});

test('transport-failure gives the same error for network and non-JSON failures', async () => {
	const rejecting = fakeRequest(async () => {
		throw new Error('xoxb-test-only');
	});
	const nonJson = fakeRequest(async () => new Response('nope'));
	await expect(slackWhoAmI('xoxb-test-only', rejecting)).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message: refusal
	});
	await expect(slackWhoAmI('xoxb-test-only', nonJson)).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message: refusal
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'transport-failure',
			evidence: 'examples-cases',
			file: 'transport-failure.json'
		},
		[
			{ name: 'request rejects', input: 'xoxb-test-only', error: refusal },
			{ name: 'non-JSON reply', input: 'xoxb-test-only', error: refusal }
		]
	);
});
