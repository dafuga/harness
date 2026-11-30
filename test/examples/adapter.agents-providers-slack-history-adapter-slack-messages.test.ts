import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { slackMessages } from '../../src/adapters/agents-providers/slack-history-adapter/slackMessages';

const unitId = 'adapter.agents-providers-slack-history-adapter-slack-messages';
const symbol = 'slackMessages';

function record(state: string, cases: Array<Record<string, unknown>>) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases as never
	);
}

test('rows are decoded with camelCase bot and reply fields', () => {
	const input = [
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
	const output = slackMessages(input);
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
	expect(output).toEqual(expected);
	expect(output[0]).not.toHaveProperty('bot_id');
	expect(output[0]).not.toHaveProperty('reply_count');
	expect(output[0]).not.toHaveProperty('latest_reply');
	record('renames-fields', [{ name: 'bot and reply fields are camelCased', input, output }]);
});

test('missing text becomes empty and unknown keys are dropped', () => {
	const input = [{ ts: '1.1', team: 'T1', blocks: [] }];
	const output = slackMessages(input);
	expect(output).toEqual([{ ts: '1.1', text: '' }]);
	expect(output[0]).not.toHaveProperty('team');
	expect(output[0]).not.toHaveProperty('blocks');
	expect(slackMessages([])).toEqual([]);
	record('text-default-and-strip', [
		{ name: 'missing text defaults to empty and unknown keys are dropped', input, output },
		{ name: 'empty page returns no rows', input: [], output: [] }
	]);
});

test('one malformed timestamp rejects the whole page', () => {
	const pages = [
		[{ ts: '1.1' }, { ts: 'abc' }],
		[{ ts: '1700000000' }],
		[{ ts: '12345678901234567.1' }],
		[{ ts: '1.1', latest_reply: 'x' }]
	];
	for (const page of pages) {
		let error: unknown;
		try {
			slackMessages(page);
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeDefined();
		expect((error as Error).name).toBe('ZodError');
	}
	expect(() => slackMessages([{ ts: '1.1' }, { ts: 'abc' }])).toThrow();
	record(
		'bad-timestamp-fails-page',
		pages.map((page, index) => ({
			name: `malformed timestamp case ${index + 1} rejects the page`,
			input: page,
			error: 'ZodError'
		}))
	);
});

test('non-arrays and wrongly typed fields throw', () => {
	const cases = [
		{ name: 'non-array page throws', input: { ts: '1.1' } },
		{ name: 'null text throws', input: [{ ts: '1.1', text: null }] },
		{
			name: 'reaction without users throws',
			input: [{ ts: '1.1', reactions: [{ name: 'a', count: 1 }] }]
		}
	];
	for (const item of cases) {
		expect(() => slackMessages(item.input)).toThrow();
	}
	record(
		'wrong-shape-throws',
		cases.map(({ name, input }) => ({ name, input, error: 'ZodError' }))
	);
});
