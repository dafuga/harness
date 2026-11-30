import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parseXDigestOutbox } from '../../src/services/agents-providers/x-digest-send-service/parseXDigestOutbox';

const unitId = 'service.agents-providers-x-digest-send-service-parse-xdigest-outbox';
const symbol = 'parseXDigestOutbox';
const day = '2026-01-02';
const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);

test('A same-day file with messages is returned', () => {
	const value = { version: 1, day, messages: ['hi'] };
	const twelve = { version: 1, day, messages: Array.from({ length: 12 }, (_, i) => `m${i}`) };
	const longMessage = { version: 1, day, messages: ['a'.repeat(4000)] };
	const text = JSON.stringify(value);
	const parsed = parseXDigestOutbox(text, day);
	const parsedTwelve = parseXDigestOutbox(JSON.stringify(twelve), day);
	const parsedLong = parseXDigestOutbox(JSON.stringify(longMessage), day);

	expect(parsed).toStrictEqual(value);
	expect(parsedTwelve).toStrictEqual(twelve);
	expect(parsedLong).toStrictEqual(longMessage);
	record('accepts-messages', [
		{
			name: 'one message for the same day is returned unchanged',
			input: { text, day },
			output: parsed
		},
		{
			name: 'twelve messages for the same day are returned unchanged',
			input: { text: JSON.stringify(twelve), day },
			output: parsedTwelve
		},
		{
			name: 'a 4000-character message for the same day is returned unchanged',
			input: { text: JSON.stringify(longMessage), day },
			output: parsedLong
		}
	]);
});

test('A same-day blocked file is returned', () => {
	const cases = (['signed-out', 'site-check'] as const).map((blocked) => {
		const value = { version: 1, day, blocked };
		const text = JSON.stringify(value);
		return { name: `blocked ${blocked} for the same day is returned unchanged`, text, value };
	});
	const outputs = cases.map(({ text }) => parseXDigestOutbox(text, day));

	cases.forEach(({ value }, index) => expect(outputs[index]).toStrictEqual(value));
	record(
		'accepts-blocked',
		cases.map(({ name, text }, index) => ({
			name,
			input: { text, day },
			output: outputs[index]
		}))
	);
});

test('A file for another day is rejected', () => {
	const text = JSON.stringify({ version: 1, day: '2026-01-01', messages: ['hi'] });
	const output = parseXDigestOutbox(text, day);

	expect(output).toBeUndefined();
	record('wrong-day-rejected', [
		{
			name: 'a file dated 2026-01-01 is rejected when the day is 2026-01-02',
			input: { text, day },
			output
		}
	]);
});

test('Out-of-bounds messages are rejected', () => {
	const bounds: Array<{ name: string; messages: string[] }> = [
		{ name: 'an empty message list is rejected', messages: [] },
		{
			name: 'thirteen messages are rejected',
			messages: Array.from({ length: 13 }, (_, i) => `m${i}`)
		},
		{ name: 'an empty message is rejected', messages: [''] },
		{ name: 'a 4001-character message is rejected', messages: ['a'.repeat(4001)] }
	];
	const cases = bounds.map(({ name, messages }) => {
		const text = JSON.stringify({ version: 1, day, messages });
		return { name, input: { text, day }, output: parseXDigestOutbox(text, day) };
	});

	cases.forEach(({ output }) => expect(output).toBeUndefined());
	record('bounds-rejected', cases);
});

test('Extra keys and bad shapes are rejected', () => {
	const bad: Array<{ name: string; text: string }> = [
		{
			name: 'a valid object with a channel destination is rejected',
			text: JSON.stringify({ version: 1, day, messages: ['hi'], channel: 'C1' })
		},
		{
			name: 'a file with both messages and blocked is rejected',
			text: JSON.stringify({ version: 1, day, messages: ['hi'], blocked: 'signed-out' })
		},
		{
			name: 'a version 2 file is rejected',
			text: JSON.stringify({ version: 2, day, messages: ['hi'] })
		},
		{
			name: 'an unknown blocked reason is rejected',
			text: JSON.stringify({ version: 1, day, blocked: 'other' })
		},
		{ name: 'truncated JSON text is rejected', text: '{oops' },
		{ name: 'the JSON literal null is rejected', text: 'null' },
		{ name: 'empty text is rejected', text: '' }
	];
	const cases = bad.map(({ name, text }) => ({
		name,
		input: { text, day },
		output: parseXDigestOutbox(text, day)
	}));

	cases.forEach(({ output }) => expect(output).toBeUndefined());
	record('extra-or-bad-shape-rejected', cases);
});
