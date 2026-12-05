import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readTrackerAttachmentEndpoint } from '../../src/services/projects-sessions/tracker-local-api-service/readTrackerAttachmentEndpoint';
import { storedTrackerAttachments } from '../../src/utils/projects-sessions/storedTrackerAttachments';
import type { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';

const unitId =
	'service.projects-sessions-tracker-local-api-service-read-tracker-attachment-endpoint';
const symbol = 'readTrackerAttachmentEndpoint';
const evidence = 'examples-cases';
const notFound = { status: 404, body: { error: 'no such attachment' } };

/** Stored fields for one doc ask, plus the id of its listed document. */
function askFields() {
	const fields = storedTrackerAttachments([{ kind: 'doc', title: 'Notes', markdown: '# Hi' }]);
	const id = (JSON.parse(fields.attachments as string) as Array<{ id: string }>)[0].id;
	return { fields, id };
}

/** A fake item repository whose lookups return the given row. */
function itemsReturning(row: unknown) {
	const resolve = vi.fn(() => row);
	const items = { resolve } as unknown as TrackerItemReadRepository;
	return { items, resolve };
}

test('returns-document serves the listed document for a valid id', () => {
	const { fields, id } = askFields();
	const { items, resolve } = itemsReturning({ ...fields, sensitive: null });
	const attachment = JSON.parse(fields.attachments as string)[0];
	const observed = readTrackerAttachmentEndpoint(items, ['items', 'abc123', 'attachments', id]);
	expect(observed).toEqual({ status: 200, body: { attachment, markdown: '# Hi' } });
	expect(resolve).toHaveBeenCalledWith('abc123');
	recordExampleCases(
		{ unitId, symbol, state: 'returns-document', evidence, file: 'returns-document.json' },
		[
			{
				name: 'valid id returns the listed document with its markdown',
				input: { parts: ['items', 'abc123', 'attachments', id] },
				output: observed
			}
		]
	);
});

test('other-route leaves other verbs and missing ids unhandled', () => {
	const { fields, id } = askFields();
	const { items, resolve } = itemsReturning({ ...fields, sensitive: null });
	const notes = readTrackerAttachmentEndpoint(items, ['items', 'abc123', 'notes', id]);
	const missing = readTrackerAttachmentEndpoint(items, ['items', 'abc123', 'attachments']);
	expect(notes).toBeUndefined();
	expect(missing).toBeUndefined();
	expect(resolve).not.toHaveBeenCalled();
	recordExampleCases({ unitId, symbol, state: 'other-route', evidence, file: 'other-route.json' }, [
		{
			name: 'a notes verb is not handled and never looks up the item',
			input: { parts: ['items', 'abc123', 'notes', id] },
			output: notes
		},
		{
			name: 'a request without an attachment id is not handled',
			input: { parts: ['items', 'abc123', 'attachments'] },
			output: missing
		}
	]);
});

test('unknown-id answers 404 for an attachment the item does not hold', () => {
	const { fields } = askFields();
	const { items } = itemsReturning({ ...fields, sensitive: null });
	const observed = readTrackerAttachmentEndpoint(items, [
		'items',
		'abc123',
		'attachments',
		'f'.repeat(64)
	]);
	expect(observed).toEqual(notFound);
	recordExampleCases({ unitId, symbol, state: 'unknown-id', evidence, file: 'unknown-id.json' }, [
		{
			name: 'unknown 64-character attachment id returns 404',
			input: { parts: ['items', 'abc123', 'attachments', 'f'.repeat(64)] },
			output: observed
		}
	]);
});

test('sensitive-hidden never serves documents from a sensitive item', () => {
	const { fields, id } = askFields();
	const { items } = itemsReturning({ ...fields, sensitive: 1 });
	const observed = readTrackerAttachmentEndpoint(items, ['items', 'abc123', 'attachments', id]);
	expect(observed).toEqual(notFound);
	recordExampleCases(
		{ unitId, symbol, state: 'sensitive-hidden', evidence, file: 'sensitive-hidden.json' },
		[
			{
				name: 'valid id on a sensitive item returns 404',
				input: { parts: ['items', 'abc123', 'attachments', id], sensitive: 1 },
				output: observed
			}
		]
	);
});

test('resolve-error-propagates rethrows item lookup failures', () => {
	const { id } = askFields();
	const resolve = vi.fn(() => {
		throw new Error('no item "zz"');
	});
	const items = { resolve } as unknown as TrackerItemReadRepository;
	let error: unknown;
	try {
		readTrackerAttachmentEndpoint(items, ['items', 'zz', 'attachments', id]);
	} catch (caught) {
		error = caught;
	}
	expect((error as Error).message).toBe('no item "zz"');
	expect(resolve).toHaveBeenCalledWith('zz');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'resolve-error-propagates',
			evidence,
			file: 'resolve-error-propagates.json'
		},
		[
			{
				name: 'unknown item lookup error is thrown to the caller',
				input: { parts: ['items', 'zz', 'attachments', id] },
				error: 'no item "zz"'
			}
		]
	);
});
