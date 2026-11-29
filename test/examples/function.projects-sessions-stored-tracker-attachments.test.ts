import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	readTrackerAttachment,
	storedTrackerAttachments
} from '../../src/utils/projects-sessions/storedTrackerAttachments';

function sha256(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

function errorDetails(error: unknown): { name: string; message: string; status?: number } {
	if (!(error instanceof Error)) throw new Error('Expected an Error');
	const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
	return { name: error.name, message: error.message, ...(status === undefined ? {} : { status }) };
}

test('Stores nothing for missing attachments', () => {
	const missing = storedTrackerAttachments(undefined);
	const cleared = storedTrackerAttachments(null);
	expect(missing).toEqual({ attachments: null, attachment_docs: null });
	expect(cleared).toEqual({ attachments: null, attachment_docs: null });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-stored-tracker-attachments',
			symbol: 'storedTrackerAttachments',
			state: 'stores-nothing-for-missing-attachments',
			evidence: 'examples-cases',
			file: 'stores-nothing-for-missing-attachments.json'
		},
		[
			{ name: 'undefined clears both fields', input: undefined, output: missing },
			{ name: 'null clears both fields', input: null, output: cleared }
		]
	);
});

test('Stores a link-only design without documents', () => {
	const input = [{ kind: 'design', title: 'Board', url: 'https://example.com/board' }];
	const stored = storedTrackerAttachments(input);
	expect(stored.attachment_docs).toBeNull();
	expect(JSON.parse(stored.attachments ?? 'null')).toEqual([
		{
			kind: 'design',
			title: 'Board',
			url: 'https://example.com/board',
			id: sha256('https://example.com/board'),
			bytes: 0
		}
	]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-stored-tracker-attachments',
			symbol: 'storedTrackerAttachments',
			state: 'stores-a-link-only-design-without-documents',
			evidence: 'examples-cases',
			file: 'stores-a-link-only-design-without-documents.json'
		},
		[{ name: 'design link is stored as a zero-byte listing', input, output: stored }]
	);
});

test('Packs a spec document that reads back intact', () => {
	const input = [{ kind: 'spec', title: 'Plan', markdown: '# Plan' }];
	const stored = storedTrackerAttachments(input);
	const listing = JSON.parse(stored.attachments ?? '[]')[0];
	const id = sha256(JSON.stringify({ markdown: '# Plan' }));
	const read = readTrackerAttachment(stored, id);
	const missing = readTrackerAttachment(stored, 'f'.repeat(64));
	expect(listing.bytes).toBe(6);
	expect(listing.id).toBe(id);
	expect(JSON.parse(stored.attachment_docs ?? '{}')).toHaveProperty(id);
	expect(read).toEqual({ attachment: listing, markdown: '# Plan' });
	expect(missing).toBeNull();
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-stored-tracker-attachments',
			symbol: 'storedTrackerAttachments',
			state: 'packs-a-spec-document-that-reads-back-intact',
			evidence: 'examples-cases',
			file: 'packs-a-spec-document-that-reads-back-intact.json'
		},
		[{ name: 'spec snapshot is listed and compressed', input, output: stored }]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-stored-tracker-attachments',
			symbol: 'readTrackerAttachment',
			state: 'packs-a-spec-document-that-reads-back-intact',
			evidence: 'examples-cases',
			file: 'packs-a-spec-document-that-reads-back-intact.json'
		},
		[
			{ name: 'matching id reads the spec snapshot', input: { stored, id }, output: read },
			{
				name: 'unknown id has no document',
				input: { stored, id: 'f'.repeat(64) },
				output: missing
			}
		]
	);
});

test('Rejects empty lists and specs without text', () => {
	let emptyError: ReturnType<typeof errorDetails> | undefined;
	let specError: ReturnType<typeof errorDetails> | undefined;
	try {
		storedTrackerAttachments([]);
	} catch (error) {
		emptyError = errorDetails(error);
	}
	try {
		storedTrackerAttachments([{ kind: 'spec', title: 'Plan' }]);
	} catch (error) {
		specError = errorDetails(error);
	}
	expect(emptyError).toEqual({
		name: 'Error',
		message: 'attachments must be a list of 1 to 4',
		status: 400
	});
	expect(specError?.message).toBe('a spec attachment needs its document text');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-stored-tracker-attachments',
			symbol: 'storedTrackerAttachments',
			state: 'rejects-empty-lists-and-specs-without-text',
			evidence: 'examples-cases',
			file: 'rejects-empty-lists-and-specs-without-text.json'
		},
		[
			{ name: 'empty list raises a request error', input: [], error: emptyError },
			{
				name: 'spec without markdown raises a request error',
				input: [{ kind: 'spec', title: 'Plan' }],
				error: specError
			}
		]
	);
});
