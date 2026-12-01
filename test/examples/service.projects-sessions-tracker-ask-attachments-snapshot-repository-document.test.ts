import { test, vi } from 'vitest';
import { snapshotRepositoryDocument } from '../../src/services/projects-sessions/tracker-ask-attachments/snapshotRepositoryDocument';
import type { TrackerAttachmentReader } from '../../src/services/projects-sessions/tracker-ask-attachments/githubAttachmentReader.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'service.projects-sessions-tracker-ask-attachments-snapshot-repository-document';
const symbol = 'snapshotRepositoryDocument';

test('Inlines relative repository images at the pinned commit', async () => {
	const source = { repo: 'o/r', path: 'docs/spec.md', ref: 'abc1234' };
	const markdown = '# Spec\n![shot](img/a.png)\n![web](https://x.test/b.png)';
	const file = vi.fn(async (_repo: string, path: string) =>
		path === 'docs/spec.md' ? Buffer.from(markdown) : Buffer.from('PNG')
	);
	const reader: TrackerAttachmentReader = { head: vi.fn(), file };

	const output = await snapshotRepositoryDocument(source, reader);

	expect(output).toEqual({
		markdown,
		images: { 'img/a.png': 'data:image/png;base64,UE5H' }
	});
	expect(file.mock.calls).toEqual([
		['o/r', 'docs/spec.md', 'abc1234'],
		['o/r', 'docs/img/a.png', 'abc1234']
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'inlines-relative-repository-images',
			evidence: 'examples-cases',
			file: 'inlines-relative-repository-images.json'
		},
		[
			{
				name: 'a relative repository image is inlined and a web image is skipped',
				input: { source, markdown, unreadable: [] },
				output
			}
		]
	);
});

test('Leaves out an image the reader cannot fetch', async () => {
	const source = { repo: 'o/r', path: 'docs/spec.md', ref: 'abc1234' };
	const markdown = '![shot](img/a.png)';
	const file = vi.fn(async (_repo: string, path: string) => {
		if (path === 'docs/img/a.png') throw new Error('missing');
		return Buffer.from(markdown);
	});
	const reader: TrackerAttachmentReader = { head: vi.fn(), file };

	const output = await snapshotRepositoryDocument(source, reader);

	expect(output).toEqual({ markdown: '![shot](img/a.png)' });
	expect(output).not.toHaveProperty('images');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unreadable-image-is-left-out',
			evidence: 'examples-cases',
			file: 'unreadable-image-is-left-out.json'
		},
		[
			{
				name: 'an image the reader rejects is omitted without an images key',
				input: { source, markdown, unreadable: ['docs/img/a.png'] },
				output
			}
		]
	);
});

test('Rejects when the document itself cannot be read', async () => {
	const source = { repo: 'o/r', path: 'docs/spec.md', ref: 'abc1234' };
	const file = vi.fn(() => Promise.reject(new Error('404')));
	const reader: TrackerAttachmentReader = { head: vi.fn(), file };

	const message = await snapshotRepositoryDocument(source, reader).then(
		() => 'resolved',
		(error: unknown) => (error instanceof Error ? error.message : 'not an Error')
	);

	expect(message).toBe('404');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unreadable-document-rejects',
			evidence: 'examples-cases',
			file: 'unreadable-document-rejects.json'
		},
		[
			{
				name: 'an unreadable document rejects with its reader error message',
				input: { source, unreadable: ['docs/spec.md'] },
				error: { message }
			}
		]
	);
});
