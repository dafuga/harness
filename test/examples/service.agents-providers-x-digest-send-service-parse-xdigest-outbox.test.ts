import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parseXDigestOutbox } from '../../src/services/agents-providers/x-digest-send-service/parseXDigestOutbox';

const unitId = 'service.agents-providers-x-digest-send-service-parse-xdigest-outbox';
const symbol = 'parseXDigestOutbox';
const evidence = 'examples-cases';

/** Undefined cannot be serialized into a JSON case, so record its presence explicitly. */
function presence(value: unknown) {
	return { defined: value !== undefined };
}

test('Accepts a message outbox for the requested day', () => {
	const text = JSON.stringify({ version: 1, day: '2026-11-29', messages: ['one', 'two'] });
	const outbox = parseXDigestOutbox(text, '2026-11-29');

	expect(outbox).toEqual({ version: 1, day: '2026-11-29', messages: ['one', 'two'] });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'accepts-messages-for-the-day',
			evidence,
			file: 'accepts-messages-for-the-day.json'
		},
		[
			{
				name: 'two messages for 2026-11-29 requested for 2026-11-29 are returned unchanged',
				input: { text, day: '2026-11-29' },
				output: outbox
			}
		]
	);
});

test('Accepts a blocked outbox', () => {
	const text = JSON.stringify({ version: 1, day: '2026-11-29', blocked: 'site-check' });
	const outbox = parseXDigestOutbox(text, '2026-11-29');

	expect(outbox).toEqual({ version: 1, day: '2026-11-29', blocked: 'site-check' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'accepts-blocked-outbox',
			evidence,
			file: 'accepts-blocked-outbox.json'
		},
		[
			{
				name: 'a site-check block for 2026-11-29 requested for 2026-11-29 is returned unchanged',
				input: { text, day: '2026-11-29' },
				output: outbox
			}
		]
	);
});

test("Rejects another day's outbox or one naming a destination", () => {
	const otherDayText = JSON.stringify({
		version: 1,
		day: '2026-11-28',
		messages: ['one']
	});
	const extraKeyText = JSON.stringify({
		version: 1,
		day: '2026-11-29',
		messages: ['one'],
		channel: 'C1'
	});
	const otherDay = parseXDigestOutbox(otherDayText, '2026-11-29');
	const extraKey = parseXDigestOutbox(extraKeyText, '2026-11-29');

	expect(otherDay).toBeUndefined();
	expect(extraKey).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-other-day-or-extra-destination',
			evidence,
			file: 'rejects-other-day-or-extra-destination.json'
		},
		[
			{
				name: 'an outbox for 2026-11-28 requested for 2026-11-29 is not returned',
				input: { text: otherDayText, day: '2026-11-29' },
				output: presence(otherDay)
			},
			{
				name: 'an outbox with an extra channel key naming a destination is not returned',
				input: { text: extraKeyText, day: '2026-11-29' },
				output: presence(extraKey)
			}
		]
	);
});

test('Returns undefined for text that is not JSON', () => {
	const emptyText = JSON.stringify({ version: 1, day: '2026-11-29', messages: [] });
	const notJson = parseXDigestOutbox('not json', '2026-11-29');
	const emptyMessages = parseXDigestOutbox(emptyText, '2026-11-29');

	expect(notJson).toBeUndefined();
	expect(emptyMessages).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-invalid-json',
			evidence,
			file: 'rejects-invalid-json.json'
		},
		[
			{
				name: 'text that is not JSON is not returned',
				input: { text: 'not json', day: '2026-11-29' },
				output: presence(notJson)
			},
			{
				name: 'an outbox with an empty messages list is not returned',
				input: { text: emptyText, day: '2026-11-29' },
				output: presence(emptyMessages)
			}
		]
	);
});
