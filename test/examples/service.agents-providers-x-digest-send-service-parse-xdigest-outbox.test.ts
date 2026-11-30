import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parseXDigestOutbox } from '../../src/services/agents-providers/x-digest-send-service/parseXDigestOutbox';

const day = '2026-01-02';
const unitId = 'service.agents-providers-x-digest-send-service-parse-xdigest-outbox';
const symbol = 'parseXDigestOutbox';

function record(state: string, cases: Array<{ name: string; input: unknown; output: unknown }>) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases.map(({ name, input, output }) => ({
			name,
			input,
			output: output === undefined ? null : output
		}))
	);
}

/** Asserts the parsed value equals the expected file and records it. */
function accepted(name: string, value: object) {
	const text = JSON.stringify(value);
	expect(parseXDigestOutbox(text, day)).toStrictEqual(value);
	return { name, input: { day, text }, output: value };
}

/** Asserts the text is rejected (undefined) and records it as no value. */
function rejected(name: string, text: string, fileDay = day) {
	expect(parseXDigestOutbox(text, fileDay)).toBeUndefined();
	return { name, input: { day: fileDay, text }, output: undefined };
}

function messagesFile(messages: unknown[], fileDay = day) {
	return JSON.stringify({ version: 1, day: fileDay, messages });
}

test('accepts a same-day file with messages', () => {
	record('accepts-messages', [
		accepted('one message is returned', { version: 1, day, messages: ['hi'] }),
		accepted('12 messages are returned', {
			version: 1,
			day,
			messages: Array.from({ length: 12 }, (_, index) => `message ${index}`)
		}),
		accepted('a 4000-character message is returned', {
			version: 1,
			day,
			messages: ['x'.repeat(4000)]
		})
	]);
});

test('accepts a same-day blocked file', () => {
	record('accepts-blocked', [
		accepted('signed-out block is returned unchanged', {
			version: 1,
			day,
			blocked: 'signed-out'
		}),
		accepted('site-check block is returned unchanged', {
			version: 1,
			day,
			blocked: 'site-check'
		})
	]);
});

test('rejects a file for another day', () => {
	record('wrong-day-rejected', [
		rejected(
			'previous-day messages are rejected',
			JSON.stringify({ version: 1, day: '2026-01-01', messages: ['hi'] })
		)
	]);
});

test('rejects out-of-bounds messages', () => {
	record('bounds-rejected', [
		rejected('empty messages array is rejected', messagesFile([])),
		rejected('13 messages are rejected', messagesFile(Array.from({ length: 13 }, () => 'hi'))),
		rejected('empty message text is rejected', messagesFile([''])),
		rejected('4001-character message is rejected', messagesFile(['a'.repeat(4001)]))
	]);
});

test('rejects extra keys and bad shapes', () => {
	record('extra-or-bad-shape-rejected', [
		rejected(
			'extra channel key is rejected',
			JSON.stringify({ version: 1, day, messages: ['hi'], channel: 'C1' })
		),
		rejected(
			'messages and blocked together are rejected',
			JSON.stringify({ version: 1, day, messages: ['hi'], blocked: 'signed-out' })
		),
		rejected('version 2 is rejected', JSON.stringify({ version: 2, day, messages: ['hi'] })),
		rejected(
			'unknown blocked reason is rejected',
			JSON.stringify({ version: 1, day, blocked: 'other' })
		),
		rejected('malformed JSON text is rejected', '{oops'),
		rejected('JSON null is rejected', 'null'),
		rejected('empty text is rejected', '')
	]);
});
