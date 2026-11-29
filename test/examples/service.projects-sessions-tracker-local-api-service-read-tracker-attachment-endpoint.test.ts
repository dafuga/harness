import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readTrackerAttachmentEndpoint } from '../../src/services/projects-sessions/tracker-local-api-service/readTrackerAttachmentEndpoint';
import type { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { storedTrackerAttachments } from '../../src/utils/projects-sessions/storedTrackerAttachments';
import { trackerAttachments } from '../../src/utils/projects-sessions/trackerAttachments';

const unitId =
	'service.projects-sessions-tracker-local-api-service-read-tracker-attachment-endpoint';
const symbol = 'readTrackerAttachmentEndpoint';
const evidence = 'examples-cases';

const stored = storedTrackerAttachments([{ kind: 'spec', title: 'Spec', markdown: '# Spec' }]);
const [listed] = trackerAttachments(stored.attachments);
const id = listed.id;

test("Returns the stored document of an item's attachment", () => {
	const resolve = vi.fn(() => ({ sensitive: false, ...stored }));
	const items = { resolve } as unknown as TrackerItemReadRepository;
	const path = ['items', 'abc', 'attachments', id];

	const result = readTrackerAttachmentEndpoint(items, path);

	expect(result?.status).toBe(200);
	expect(result?.body).toMatchObject({ markdown: '# Spec', attachment: { title: 'Spec' } });
	expect(resolve).toHaveBeenCalledWith('abc');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'returns-stored-document-with-200',
			evidence,
			file: 'returns-stored-document-with-200.json'
		},
		[
			{
				name: 'stored spec attachment read by its listed id',
				input: { path, stored },
				output: result
			}
		]
	);
});

test('Leaves other routes unhandled without resolving the item', () => {
	const resolve = vi.fn();
	const items = { resolve } as unknown as TrackerItemReadRepository;
	const notes = ['items', 'abc', 'notes', 'x'];
	const bare = ['items', 'abc', 'attachments'];

	const fromNotes = readTrackerAttachmentEndpoint(items, notes);
	const fromBare = readTrackerAttachmentEndpoint(items, bare);

	expect(fromNotes).toBeUndefined();
	expect(fromBare).toBeUndefined();
	expect(resolve).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'other-verb-or-missing-id-is-not-handled',
			evidence,
			file: 'other-verb-or-missing-id-is-not-handled.json'
		},
		[
			{
				name: 'another verb on an item is left unhandled',
				input: { path: notes },
				output: { present: fromNotes !== undefined }
			},
			{
				name: 'attachments segment without an id is left unhandled',
				input: { path: bare },
				output: { present: fromBare !== undefined }
			}
		]
	);
});

test('Answers 404 for a sensitive item or an unknown attachment id', () => {
	const sensitive = vi.fn(() => ({ sensitive: true, ...stored }));
	const sensitiveItems = { resolve: sensitive } as unknown as TrackerItemReadRepository;
	const readable = vi.fn(() => ({ sensitive: false, ...stored }));
	const readableItems = { resolve: readable } as unknown as TrackerItemReadRepository;
	const sensitivePath = ['items', 'abc', 'attachments', id];
	const unknownId = '0'.repeat(64);
	const unknownPath = ['items', 'abc', 'attachments', unknownId];

	const hidden = readTrackerAttachmentEndpoint(sensitiveItems, sensitivePath);
	const missing = readTrackerAttachmentEndpoint(readableItems, unknownPath);

	expect(hidden).toEqual({ status: 404, body: { error: 'no such attachment' } });
	expect(missing).toEqual({ status: 404, body: { error: 'no such attachment' } });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sensitive-or-unknown-attachment-is-404',
			evidence,
			file: 'sensitive-or-unknown-attachment-is-404.json'
		},
		[
			{
				name: 'sensitive item hides its real attachment id',
				input: { path: sensitivePath, sensitive: true },
				output: hidden
			},
			{
				name: 'readable item with an unknown attachment id',
				input: { path: unknownPath, sensitive: false },
				output: missing
			}
		]
	);
});
