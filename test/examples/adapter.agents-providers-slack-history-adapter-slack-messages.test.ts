import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { slackMessages } from '../../src/adapters/agents-providers/slack-history-adapter/slackMessages';

const unitId = 'adapter.agents-providers-slack-history-adapter-slack-messages';
const symbol = 'slackMessages';

function errorOf(run: () => unknown): { name: string; message: string } | null {
	try {
		run();
	} catch (caught) {
		const error = caught as Error;
		return { name: error.name, message: error.message };
	}
	return null;
}

test('slackMessages renames Slack bot and reply fields to camelCase', () => {
	const page = [
		{
			ts: '1700000000.000100',
			text: 'hi',
			user: 'U1',
			bot_id: 'B1',
			subtype: 'bot_message',
			reply_count: 2,
			latest_reply: '1700000001.000200',
			reactions: [{ name: 'eyes', count: 1, users: ['U2'] }]
		}
	];
	const rows = slackMessages(page);
	const expected = [
		{
			ts: '1700000000.000100',
			text: 'hi',
			user: 'U1',
			subtype: 'bot_message',
			reactions: [{ name: 'eyes', count: 1, users: ['U2'] }],
			botId: 'B1',
			replyCount: 2,
			latestReply: '1700000001.000200'
		}
	];
	expect(rows).toEqual(expected);
	expect(rows[0]).not.toHaveProperty('bot_id');
	expect(rows[0]).not.toHaveProperty('reply_count');
	expect(rows[0]).not.toHaveProperty('latest_reply');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'renames-fields',
			evidence: 'examples-cases',
			file: 'renames-fields.json'
		},
		[
			{
				name: 'bot and reply fields decode to camelCase',
				input: page,
				output: rows
			}
		]
	);
});

test('slackMessages defaults missing text and drops unknown keys', () => {
	const page = [{ ts: '1.1', team: 'T1', blocks: [] }];
	const rows = slackMessages(page);
	expect(rows).toEqual([{ ts: '1.1', text: '' }]);
	expect(rows[0]).not.toHaveProperty('team');
	expect(rows[0]).not.toHaveProperty('blocks');
	const empty = slackMessages([]);
	expect(empty).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'text-default-and-strip',
			evidence: 'examples-cases',
			file: 'text-default-and-strip.json'
		},
		[
			{ name: 'missing text becomes empty and unknown keys drop', input: page, output: rows },
			{ name: 'empty page returns no rows', input: [], output: empty }
		]
	);
});

test('slackMessages rejects a whole page when one timestamp is malformed', () => {
	expect(() => slackMessages([{ ts: '1.1' }, { ts: 'abc' }])).toThrow();
	const noFraction = errorOf(() => slackMessages([{ ts: '1700000000' }]));
	const tooManyIntegerDigits = errorOf(() => slackMessages([{ ts: '12345678901234567.1' }]));
	const badLatestReply = errorOf(() => slackMessages([{ ts: '1.1', latest_reply: 'x' }]));
	const malformed = errorOf(() => slackMessages([{ ts: '1.1' }, { ts: 'abc' }]));
	for (const error of [malformed, noFraction, tooManyIntegerDigits, badLatestReply]) {
		expect(error).not.toBeNull();
		expect(error?.name).toBe('ZodError');
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'bad-timestamp-fails-page',
			evidence: 'examples-cases',
			file: 'bad-timestamp-fails-page.json'
		},
		[
			{
				name: 'one malformed ts rejects the page',
				input: [{ ts: '1.1' }, { ts: 'abc' }],
				error: malformed
			},
			{ name: 'ts without fraction is rejected', input: [{ ts: '1700000000' }], error: noFraction },
			{
				name: 'ts with 17 integer digits is rejected',
				input: [{ ts: '12345678901234567.1' }],
				error: tooManyIntegerDigits
			},
			{
				name: 'non-timestamp latest_reply is rejected',
				input: [{ ts: '1.1', latest_reply: 'x' }],
				error: badLatestReply
			}
		]
	);
});

test('slackMessages throws for non-arrays and wrongly typed fields', () => {
	const notArray = errorOf(() => slackMessages({ ts: '1.1' }));
	const nullText = errorOf(() => slackMessages([{ ts: '1.1', text: null }]));
	const missingUsers = errorOf(() =>
		slackMessages([{ ts: '1.1', reactions: [{ name: 'a', count: 1 }] }])
	);
	expect(() => slackMessages({ ts: '1.1' })).toThrow();
	expect(() => slackMessages([{ ts: '1.1', text: null }])).toThrow();
	expect(() => slackMessages([{ ts: '1.1', reactions: [{ name: 'a', count: 1 }] }])).toThrow();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'wrong-shape-throws',
			evidence: 'examples-cases',
			file: 'wrong-shape-throws.json'
		},
		[
			{ name: 'non-array page throws', input: { ts: '1.1' }, error: notArray },
			{
				name: 'null text throws',
				input: [{ ts: '1.1', text: null }],
				error: nullText
			},
			{
				name: 'reaction without users throws',
				input: [{ ts: '1.1', reactions: [{ name: 'a', count: 1 }] }],
				error: missingUsers
			}
		]
	);
});
