import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { storedTrackerAttachments } from '../../src/utils/projects-sessions/storedTrackerAttachments';
import { phoneAskAttachments } from '../../src/services/projects-sessions/tracker-phone-replica-service/phoneAskAttachments';

const unitId = 'service.projects-sessions-tracker-phone-replica-service-phone-ask-attachments';
const symbol = 'phoneAskAttachments';
const img = 'data:image/png;base64,' + 'A'.repeat(70000);

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('a small document travels with its listing', () => {
	const list = [{ kind: 'doc' as const, title: 'Notes', markdown: '# Hi' }];
	const stored = storedTrackerAttachments(list);
	const result = phoneAskAttachments(stored);
	expect(result).toEqual({
		attachments: [{ ...JSON.parse(stored.attachments as string)[0], content: { markdown: '# Hi' } }]
	});
	record('inlines', [
		{
			name: 'one small doc listed with its markdown',
			input: { kind: 'doc', markdown: '# Hi' },
			output: result
		}
	]);
});

test('images are dropped when they do not fit', () => {
	const big = [{ kind: 'doc' as const, title: 'N', markdown: 'body', images: { 'a.png': img } }];
	const small = [
		{
			kind: 'doc' as const,
			title: 'N',
			markdown: 'body',
			images: { 'a.png': 'data:image/png;base64,AAAA' }
		}
	];
	const bigResult = phoneAskAttachments(storedTrackerAttachments(big));
	const smallResult = phoneAskAttachments(storedTrackerAttachments(small));
	expect(bigResult.attachments?.[0]?.content).toEqual({ markdown: 'body' });
	expect(smallResult.attachments?.[0]?.content).toEqual({
		markdown: 'body',
		images: { 'a.png': 'data:image/png;base64,AAAA' }
	});
	record('drops-images', [
		{
			name: 'image of 70 KB is dropped, text kept',
			input: { imageChars: img.length },
			output: bigResult
		},
		{ name: 'small image is kept with the text', input: { imageChars: 30 }, output: smallResult }
	]);
});

test('the 64 KiB budget is shared in listing order', () => {
	const list = [
		{ kind: 'doc' as const, title: 'One', markdown: 'a'.repeat(40000) },
		{ kind: 'doc' as const, title: 'Two', markdown: 'b'.repeat(40000) },
		{ kind: 'doc' as const, title: 'Three', markdown: 'c'.repeat(100) }
	];
	const result = phoneAskAttachments(storedTrackerAttachments(list));
	const [first, second, third] = result.attachments ?? [];
	expect(first?.content).toEqual({ markdown: 'a'.repeat(40000) });
	expect(second).toBeDefined();
	expect(second).not.toHaveProperty('content');
	expect(third?.content).toEqual({ markdown: 'c'.repeat(100) });
	record('shared-budget', [
		{
			name: 'first and third carry content, second is listed only',
			input: { markdownBytes: [40000, 40000, 100] },
			output: { withContent: [true, false, true] }
		}
	]);
});

test('link-only designs and unreadable documents are listed without content', () => {
	const design = storedTrackerAttachments([
		{ kind: 'design' as const, title: 'D', url: 'https://example.test/d' }
	]);
	const designResult = phoneAskAttachments(design);
	const doc = storedTrackerAttachments([{ kind: 'doc' as const, title: 'Doc', markdown: 'text' }]);
	const brokenResult = phoneAskAttachments({ ...doc, attachment_docs: null });
	for (const result of [designResult, brokenResult]) {
		expect(result.attachments).toHaveLength(1);
		expect(result.attachments?.[0]).not.toHaveProperty('content');
	}
	record('link-only-and-broken', [
		{
			name: 'link-only design is listed without content',
			input: { kind: 'design' },
			output: designResult
		},
		{
			name: 'doc with null attachment_docs is listed',
			input: { attachment_docs: null },
			output: brokenResult
		}
	]);
});

test('titles are redacted', () => {
	const stored = storedTrackerAttachments([
		{ kind: 'design' as const, title: 'see /Users/someone/file', url: 'https://example.test/d' }
	]);
	const result = phoneAskAttachments(stored);
	expect(result.attachments?.[0]?.title).toBe('see [redacted]');
	record('sanitizes-title', [
		{
			name: 'local path in title is replaced',
			input: { title: 'see /Users/someone/file' },
			output: { title: result.attachments?.[0]?.title }
		}
	]);
});

test('no attachments gives an empty object', () => {
	const none = phoneAskAttachments({});
	const broken = phoneAskAttachments({ attachments: 'not json' });
	expect(none).toEqual({});
	expect(broken).toEqual({});
	record('none', [
		{ name: 'no stored attachments gives an empty object', input: {}, output: none },
		{
			name: 'unreadable listing gives an empty object',
			input: { attachments: 'not json' },
			output: broken
		}
	]);
});
