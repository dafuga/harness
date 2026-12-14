import { test } from 'vitest';
import { ZodError } from 'zod';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { slackMessages } from '../../src/adapters/agents-providers/slack-history-adapter/slackMessages';

const unitId = 'adapter.agents-providers-slack-history-adapter-slack-messages';

function thrownBy(run: () => unknown): unknown {
	try {
		run();
	} catch (error) {
		return error;
	}
	return undefined;
}

function zodFailure(error: unknown): { type: string; issueCodes: string[] } {
	const issueCodes = error instanceof ZodError ? error.issues.map(({ code }) => code) : [];
	return { type: 'ZodError', issueCodes };
}

test('Maps Slack message fields to camel case', () => {
	const input = [
		{
			ts: '1700000000.000100',
			text: 'hi',
			user: 'U1',
			bot_id: 'B1',
			reply_count: 2,
			latest_reply: '1700000001.000200',
			reactions: [{ name: 'eyes', count: 1, users: ['U1'] }]
		}
	];
	const result = slackMessages(input);
	expect(result).toEqual([
		{
			ts: '1700000000.000100',
			text: 'hi',
			user: 'U1',
			botId: 'B1',
			replyCount: 2,
			latestReply: '1700000001.000200',
			reactions: [{ name: 'eyes', count: 1, users: ['U1'] }]
		}
	]);
	expect(result[0]).not.toHaveProperty('bot_id');
	recordExampleCases(
		{
			unitId,
			symbol: 'slackMessages',
			state: 'maps-slack-fields-to-camel-case',
			evidence: 'examples-cases',
			file: 'maps-slack-fields-to-camel-case.json'
		},
		[{ name: 'Slack rows with snake case fields', input, output: result }]
	);
});

test('Defaults missing text to an empty string', () => {
	const input = [{ ts: '1.2' }];
	const result = slackMessages(input);
	expect(result[0].text).toBe('');
	expect(result[0].botId).toBeUndefined();
	expect(result[0].replyCount).toBeUndefined();
	expect(result[0].latestReply).toBeUndefined();
	const row = result[0];
	recordExampleCases(
		{
			unitId,
			symbol: 'slackMessages',
			state: 'defaults-missing-text-to-empty',
			evidence: 'examples-cases',
			file: 'defaults-missing-text-to-empty.json'
		},
		[
			{ name: 'row with only a timestamp', input, output: result },
			{
				name: 'optional fields are absent from the row',
				input,
				output: {
					textDefaulted: row.text === '',
					botIdDefined: row.botId !== undefined,
					replyCountDefined: row.replyCount !== undefined,
					latestReplyDefined: row.latestReply !== undefined
				}
			}
		]
	);
});

test('Throws on an unreadable message page', () => {
	const badTimestamp = [{ ts: 'not-a-timestamp' }];
	const badPage = { messages: [] };
	expect(() => slackMessages(badTimestamp)).toThrow(ZodError);
	expect(() => slackMessages(badPage)).toThrow(ZodError);
	recordExampleCases(
		{
			unitId,
			symbol: 'slackMessages',
			state: 'throws-on-unreadable-page',
			evidence: 'examples-cases',
			file: 'throws-on-unreadable-page.json'
		},
		[
			{
				name: 'row timestamp is not a Slack timestamp',
				input: badTimestamp,
				error: zodFailure(thrownBy(() => slackMessages(badTimestamp)))
			},
			{
				name: 'page is an object rather than an array',
				input: badPage,
				error: zodFailure(thrownBy(() => slackMessages(badPage)))
			}
		]
	);
});
