import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { inboxDocuments } from '../../packages/desktop/src/lib/development-tooling/tracker-inbox/inboxDocuments';
import type {
	InboxAttachment,
	TrackerInboxSource
} from '../../packages/desktop/src/models/development-tooling/TrackerInbox.types';

function sourceWithDocument(document: TrackerInboxSource['document']): TrackerInboxSource {
	return {
		overview: vi.fn(),
		search: vi.fn(),
		detail: vi.fn(),
		document,
		write: vi.fn(),
		writes: vi.fn(),
		discard: vi.fn()
	};
}

const attachment: InboxAttachment = {
	id: 'attachment-17',
	kind: 'doc',
	title: 'Design notes',
	bytes: 42
};

test('Returns embedded content without reading the source', async () => {
	const content = { markdown: '# Inline notes', images: { 'diagram.png': 'inline-image' } };
	const readDocument = vi.fn<NonNullable<TrackerInboxSource['document']>>();
	const source = sourceWithDocument(readDocument);
	const read = inboxDocuments(source, 'item-23');
	const output = await read({ ...attachment, content });

	expect(output).toEqual(content);
	expect(readDocument).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'desktop.module.development-tooling-tracker-inbox-inbox-documents',
			symbol: 'inboxDocuments',
			state: 'returns-embedded-content-without-reading-the-source',
			evidence: 'examples-cases',
			file: 'returns-embedded-content-without-reading-the-source.json'
		},
		[
			{
				name: 'returns attachment content and skips the injected reader',
				input: { itemId: 'item-23', attachment: { ...attachment, content } },
				output
			}
		]
	);
});

test('Loads the document for the specific item and attachment', async () => {
	const fixture = { markdown: '# Loaded notes', images: { 'map.png': 'loaded-image' } };
	const readDocument = vi.fn<NonNullable<TrackerInboxSource['document']>>().mockResolvedValue({
		value: fixture,
		freshness: 'current',
		lastSyncedAt: null,
		partial: false
	});
	const source = sourceWithDocument(readDocument);
	const read = inboxDocuments(source, 'item-81');
	const output = await read(attachment);

	expect(readDocument).toHaveBeenCalledWith('item-81', 'attachment-17');
	expect(output).toEqual(fixture);
	recordExampleCases(
		{
			unitId: 'desktop.module.development-tooling-tracker-inbox-inbox-documents',
			symbol: 'inboxDocuments',
			state: 'loads-the-document-for-the-specific-item-and-attachment',
			evidence: 'examples-cases',
			file: 'loads-the-document-for-the-specific-item-and-attachment.json'
		},
		[
			{
				name: 'loads content using the requested item and attachment identifiers',
				input: { itemId: 'item-81', attachment, reply: { value: fixture } },
				output
			}
		]
	);
});

test('Returns null when no document is available', async () => {
	const withoutReader = sourceWithDocument(undefined);
	const omittedOutput = await inboxDocuments(withoutReader, 'item-90')(attachment);
	const emptyReader = vi
		.fn<NonNullable<TrackerInboxSource['document']>>()
		.mockResolvedValue({ freshness: 'unavailable', lastSyncedAt: null, partial: true });
	const withEmptyReply = sourceWithDocument(emptyReader);
	const emptyOutput = await inboxDocuments(withEmptyReply, 'item-91')(attachment);

	expect(omittedOutput).toBeNull();
	expect(emptyOutput).toBeNull();
	expect(emptyReader).toHaveBeenCalledWith('item-91', 'attachment-17');
	recordExampleCases(
		{
			unitId: 'desktop.module.development-tooling-tracker-inbox-inbox-documents',
			symbol: 'inboxDocuments',
			state: 'returns-null-when-no-document-is-available',
			evidence: 'examples-cases',
			file: 'returns-null-when-no-document-is-available.json'
		},
		[
			{
				name: 'returns null when the source omits its document reader',
				input: { itemId: 'item-90', attachment, documentMethod: 'omitted' },
				output: omittedOutput
			},
			{
				name: 'returns null when the source reply has no value',
				input: { itemId: 'item-91', attachment, reply: { freshness: 'unavailable' } },
				output: emptyOutput
			}
		]
	);
});
