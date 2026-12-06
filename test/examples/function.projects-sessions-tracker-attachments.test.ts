import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerAttachmentFields,
	trackerAttachmentListing,
	trackerAttachments
} from '../../src/utils/projects-sessions/trackerAttachments';

const listing = {
	kind: 'spec',
	title: '  Example specification  ',
	repo: 'fictional/project',
	ref: 'a'.repeat(64),
	bytes: 15,
	id: 'b'.repeat(64)
};

function metadata(state: string) {
	return {
		unitId: 'function.projects-sessions-tracker-attachments',
		symbol: 'trackerAttachments',
		state,
		evidence: 'examples-cases',
		file: `${state}.json`
	};
}

test('Reads attachments from arrays and stored JSON', () => {
	const arrayOutput = trackerAttachments([listing]);
	const jsonOutput = trackerAttachments(JSON.stringify([listing]));
	const normalized = { ...listing, title: 'Example specification' };
	expect(arrayOutput).toEqual([normalized]);
	expect(jsonOutput).toEqual([normalized]);
	recordExampleCases(metadata('reads-attachments-from-arrays-and-stored-json'), [
		{ name: 'parsed array', input: { stored: [listing] }, output: arrayOutput },
		{ name: 'stored JSON', input: { stored: JSON.stringify([listing]) }, output: jsonOutput }
	]);
});

test('Returns no attachments for absent or malformed listings', () => {
	const cases: Array<{
		name: string;
		stored: null | undefined | string | object | object[];
		input: object;
	}> = [
		{ name: 'null', stored: null, input: { stored: null } },
		{ name: 'undefined', stored: undefined, input: { storedWasUndefined: true } },
		{ name: 'unreadable JSON', stored: '{unreadable', input: { stored: '{unreadable' } },
		{ name: 'bare object', stored: { kind: 'spec' }, input: { stored: { kind: 'spec' } } },
		{
			name: 'invalid array entry',
			stored: [{ ...listing, bytes: -1 }],
			input: { stored: [{ ...listing, bytes: -1 }] }
		}
	];
	const outputs = cases.map(({ stored }) => trackerAttachments(stored));
	const fields = trackerAttachmentFields([{ ...listing, bytes: -1 }]);
	outputs.forEach((output) => expect(output).toEqual([]));
	expect(fields).toEqual({});
	recordExampleCases(metadata('returns-no-attachments-for-absent-or-malformed-listings'), [
		...cases.map(({ name, input }, index) => ({
			name,
			input,
			output: outputs[index]
		}))
	]);
	recordExampleCases(metadata('returns-no-attachments-for-absent-or-malformed-listings'), [
		{
			name: 'empty optional field for an invalid listing',
			input: { stored: [{ ...listing, bytes: -1 }] },
			output: fields
		}
	]);
});

test('Provides the optional field when a listing is present', () => {
	const design = {
		kind: 'design',
		title: 'Example canvas',
		url: 'https://example.invalid/canvas',
		bytes: 0,
		id: 'c'.repeat(64)
	};
	const fields = trackerAttachmentFields([design]);
	const invalidKind = trackerAttachmentListing.safeParse({ ...design, kind: 'unknown' });
	expect(fields).toEqual({ attachments: [design] });
	expect(invalidKind.success).toBe(false);
	recordExampleCases(metadata('provides-the-optional-field-when-a-listing-is-present'), [
		{ name: 'design link listing', input: { stored: [design] }, output: fields }
	]);
	recordExampleCases(metadata('provides-the-optional-field-when-a-listing-is-present'), [
		{
			name: 'unrecognized kind rejected by listing schema',
			input: { kind: 'unknown' },
			output: { success: invalidKind.success }
		}
	]);
});
