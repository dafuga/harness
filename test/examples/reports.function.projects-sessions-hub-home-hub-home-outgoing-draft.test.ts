import { test } from 'vitest';
import { ZodError } from 'zod';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	outgoingHref,
	readOutgoingDraft,
	readOutgoingQueue
} from '../../packages/reports/src/components/projects-sessions/hub-home/hubHomeOutgoingDraft';

const validDraft = {
	id: 'd1',
	revision: 1,
	status: 'draft',
	delivery: 'idle',
	message: {
		channel: 'gmail',
		account: 'me@example.com',
		to: ['a@example.com'],
		cc: [],
		body: 'Hi'
	}
};

test('Reads a valid draft and strips unknown fields', () => {
	const output = readOutgoingDraft({ ...validDraft, secret: 'x' });
	expect(output).toEqual(validDraft);
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-outgoing-draft',
			symbol: 'readOutgoingDraft',
			state: 'reads-a-valid-draft-and-strips-unknown-fields',
			evidence: 'examples-cases',
			file: 'reads-a-valid-draft-and-strips-unknown-fields.json'
		},
		[{ name: 'draft with unknown secret field', input: { ...validDraft, secret: 'x' }, output }]
	);
});

test('Rejects a draft with an unknown channel or zero revision', () => {
	const badChannel = { ...validDraft, message: { ...validDraft.message, channel: 'fax' } };
	const zeroRevision = { ...validDraft, revision: 0 };
	expect(() => readOutgoingDraft(badChannel)).toThrow(ZodError);
	expect(() => readOutgoingDraft(zeroRevision)).toThrow(ZodError);
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-outgoing-draft',
			symbol: 'readOutgoingDraft',
			state: 'rejects-a-draft-with-an-unknown-channel-or-zero-revision',
			evidence: 'examples-cases',
			file: 'rejects-a-draft-with-an-unknown-channel-or-zero-revision.json'
		},
		[
			{ name: 'unknown channel', input: badChannel, output: { rejected: true } },
			{ name: 'zero revision', input: zeroRevision, output: { rejected: true } }
		]
	);
});

test('Reads an empty queue', () => {
	const output = readOutgoingQueue([]);
	expect(output).toEqual([]);
	expect(() => readOutgoingQueue('nope')).toThrow(ZodError);
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-outgoing-draft',
			symbol: 'readOutgoingQueue',
			state: 'reads-an-empty-queue',
			evidence: 'examples-cases',
			file: 'reads-an-empty-queue.json'
		},
		[
			{ name: 'empty queue', input: [], output },
			{ name: 'invalid queue', input: 'nope', output: { rejected: true } }
		]
	);
});

test('Outgoing href keeps only http addresses', () => {
	const outputs = {
		https: outgoingHref('https://mail.example.com/t/1'),
		javascript: outgoingHref('javascript:alert(1)'),
		invalid: outgoingHref('not a url'),
		missing: outgoingHref(undefined)
	};
	expect(outputs.https).toBe('https://mail.example.com/t/1');
	expect(outputs.javascript).toBeUndefined();
	expect(outputs.invalid).toBeUndefined();
	expect(outputs.missing).toBeUndefined();
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-outgoing-draft',
			symbol: 'readOutgoingDraft',
			state: 'outgoing-href-keeps-only-http-addresses',
			evidence: 'examples-cases',
			file: 'outgoing-href-keeps-only-http-addresses.json'
		},
		[
			{ name: 'HTTPS address', input: 'https://mail.example.com/t/1', output: outputs.https },
			{ name: 'JavaScript address', input: 'javascript:alert(1)', output: { present: false } },
			{ name: 'invalid address', input: 'not a url', output: { present: false } },
			{ name: 'missing address', input: null, output: { present: false } }
		]
	);
});
