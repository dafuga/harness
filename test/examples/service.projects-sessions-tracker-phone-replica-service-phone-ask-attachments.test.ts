import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { storedTrackerAttachments } from '../../src/utils/projects-sessions/storedTrackerAttachments';
import { phoneAskAttachments } from '../../src/services/projects-sessions/tracker-phone-replica-service/phoneAskAttachments';

const unitId = 'service.projects-sessions-tracker-phone-replica-service-phone-ask-attachments';
const symbol = 'phoneAskAttachments';

/** Stores a listing the way the Tracker does, so every fixture carries real ids and documents. */
function store(list: Parameters<typeof storedTrackerAttachments>[0]) {
	return storedTrackerAttachments(list);
}

test('a small document travels with its listing', () => {
	const stored = store([{ kind: 'doc', title: 'Notes', markdown: '# Hi' }]);
	const result = phoneAskAttachments(stored);
	expect(result).toEqual({
		attachments: [{ ...JSON.parse(stored.attachments ?? 'null')[0], content: { markdown: '# Hi' } }]
	});
	recordExampleCases(
		{ unitId, symbol, state: 'inlines', evidence: 'examples-cases', file: 'inlines.json' },
		[{ name: 'small document is inlined with its listing', input: stored, output: result }]
	);
});

test('images are dropped when they do not fit', () => {
	const image = 'data:image/png;base64,' + 'A'.repeat(70000);
	const oversized = store([
		{ kind: 'doc', title: 'N', markdown: 'body', images: { 'a.png': image } }
	]);
	const small = store([
		{
			kind: 'doc',
			title: 'N',
			markdown: 'body',
			images: { 'a.png': 'data:image/png;base64,AAAA' }
		}
	]);
	const droppedResult = phoneAskAttachments(oversized);
	const keptResult = phoneAskAttachments(small);
	expect(droppedResult.attachments?.[0]?.content).toEqual({ markdown: 'body' });
	expect(keptResult.attachments?.[0]?.content).toEqual({
		markdown: 'body',
		images: { 'a.png': 'data:image/png;base64,AAAA' }
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'drops-images',
			evidence: 'examples-cases',
			file: 'drops-images.json'
		},
		[
			{
				name: 'oversized image is dropped, markdown kept',
				input: oversized,
				output: droppedResult
			},
			{ name: 'small image is kept with markdown', input: small, output: keptResult }
		]
	);
});

test('the 64 KiB budget is shared in listing order', () => {
	const stored = store([
		{ kind: 'doc', title: 'First', markdown: 'a'.repeat(40000) },
		{ kind: 'doc', title: 'Second', markdown: 'b'.repeat(40000) },
		{ kind: 'doc', title: 'Third', markdown: 'c'.repeat(100) }
	]);
	const result = phoneAskAttachments(stored);
	const entries = result.attachments ?? [];
	expect(entries).toHaveLength(3);
	expect(entries[0]?.content).toEqual({ markdown: 'a'.repeat(40000) });
	expect('content' in (entries[1] ?? {})).toBe(false);
	expect(entries[2]?.content).toEqual({ markdown: 'c'.repeat(100) });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'shared-budget',
			evidence: 'examples-cases',
			file: 'shared-budget.json'
		},
		[
			{
				name: 'second document overflows the shared budget and is listed only',
				input: stored,
				output: result
			}
		]
	);
});

test('link-only designs and unreadable documents are listed without content', () => {
	const design = store([{ kind: 'design', title: 'D', url: 'https://example.test/d' }]);
	const designResult = phoneAskAttachments(design);
	const doc = store([{ kind: 'doc', title: 'Notes', markdown: '# Hi' }]);
	const unreadable = phoneAskAttachments({ ...doc, attachment_docs: null });
	expect(designResult.attachments).toHaveLength(1);
	expect('content' in (designResult.attachments?.[0] ?? {})).toBe(false);
	expect(unreadable.attachments).toHaveLength(1);
	expect('content' in (unreadable.attachments?.[0] ?? {})).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'link-only-and-broken',
			evidence: 'examples-cases',
			file: 'link-only-and-broken.json'
		},
		[
			{ name: 'link-only design is listed without content', input: design, output: designResult },
			{
				name: 'unreadable document is listed without content',
				input: { ...doc, attachment_docs: null },
				output: unreadable
			}
		]
	);
});

test('titles are redacted before they are listed', () => {
	const stored = store([
		{ kind: 'design', title: 'see /Users/someone/file', url: 'https://example.test/d' }
	]);
	const result = phoneAskAttachments(stored);
	expect(result.attachments?.[0]?.title).toBe('see [redacted]');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sanitizes-title',
			evidence: 'examples-cases',
			file: 'sanitizes-title.json'
		},
		[{ name: 'absolute home path in title is redacted', input: stored, output: result }]
	);
});

test('no attachments gives an empty object', () => {
	const absent = phoneAskAttachments({});
	const unparsable = phoneAskAttachments({ attachments: 'not json' });
	expect(absent).toEqual({});
	expect(unparsable).toEqual({});
	recordExampleCases(
		{ unitId, symbol, state: 'none', evidence: 'examples-cases', file: 'none.json' },
		[
			{ name: 'empty stored value has no attachments', input: {}, output: absent },
			{
				name: 'unparsable attachments text has no attachments',
				input: { attachments: 'not json' },
				output: unparsable
			}
		]
	);
});
