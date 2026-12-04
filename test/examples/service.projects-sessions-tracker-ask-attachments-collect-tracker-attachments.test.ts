import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { collectTrackerAttachments } from '../../src/services/projects-sessions/tracker-ask-attachments/collectTrackerAttachments';
import { createTempDirectorySync } from '../support/temporary';

const unitId = 'service.projects-sessions-tracker-ask-attachments-collect-tracker-attachments';
const record = (state: string, input: unknown, output: unknown) =>
	recordExampleCases(
		{
			unitId,
			symbol: 'collectTrackerAttachments',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'collect attachments', input, output }]
	);
const errorMessage = (error: unknown) => (error instanceof TypeError ? error.message : '');

test('A --spec word is pinned to the pull request head and carries its markdown', async () => {
	const reader = {
		head: vi.fn(async () => 'abcdef1234567890'),
		file: vi.fn(async () => Buffer.from('# Spec'))
	};
	const input = { spec: ['acme/widgets#7:docs/spec.md'] };
	const output = await collectTrackerAttachments(input, reader);
	expect(reader.head).toHaveBeenCalledTimes(1);
	expect(reader.head).toHaveBeenCalledWith('acme/widgets', 7);
	expect(reader.file).toHaveBeenCalledTimes(1);
	expect(reader.file).toHaveBeenCalledWith('acme/widgets', 'docs/spec.md', 'abcdef1234567890');
	expect(output).toEqual([
		{
			kind: 'spec',
			title: 'spec.md',
			repo: 'acme/widgets',
			path: 'docs/spec.md',
			pr: 7,
			ref: 'abcdef1234567890',
			markdown: '# Spec'
		}
	]);
	record('spec-with-pull-request-resolves-head-and-snapshots-file', input, output);
});

test('A word that names a commit does not ask for the pull request head', async () => {
	const reader = { head: vi.fn(), file: vi.fn(async () => Buffer.from('# Spec')) };
	const input = { spec: ['acme/widgets:docs/spec.md@abc1234'] };
	const output = await collectTrackerAttachments(input, reader);
	expect(reader.head).not.toHaveBeenCalled();
	expect(reader.file).toHaveBeenCalledWith('acme/widgets', 'docs/spec.md', 'abc1234');
	expect(output).toEqual([
		{
			kind: 'spec',
			title: 'spec.md',
			repo: 'acme/widgets',
			path: 'docs/spec.md',
			ref: 'abc1234',
			markdown: '# Spec'
		}
	]);
	record('spec-with-pinned-commit-skips-head-lookup', input, output);
});

test('Relative images in the document are inlined as data addresses at the same commit', async () => {
	const reader = {
		head: vi.fn(async () => 'abcdef1234567890'),
		file: vi.fn(async (_repo: string, path: string) =>
			Buffer.from(
				path.endsWith('.md') ? '# S\n![flow](flow.png)\n![web](https://example.com/a.png)' : 'png'
			)
		)
	};
	const input = { spec: ['acme/widgets#7:docs/spec.md'] };
	const output = await collectTrackerAttachments(input, reader);
	expect(reader.file).toHaveBeenCalledTimes(2);
	expect(reader.file).toHaveBeenNthCalledWith(
		1,
		'acme/widgets',
		'docs/spec.md',
		'abcdef1234567890'
	);
	expect(reader.file).toHaveBeenNthCalledWith(
		2,
		'acme/widgets',
		'docs/flow.png',
		'abcdef1234567890'
	);
	expect(output).toHaveLength(1);
	expect(output[0].images).toEqual({ 'flow.png': 'data:image/png;base64,cG5n' });
	record('spec-snapshot-includes-relative-repository-images', input, output);
});

test('A --spec word that is not owner/repo#PR:path is a TypeError', async () => {
	const reader = { head: vi.fn(), file: vi.fn() };
	const words = ['notes.md', 'acme/widgets:docs/spec.md', 'acme/widgets#7:../secret.md'];
	for (const word of words) {
		const error = await collectTrackerAttachments({ spec: [word] }, reader).catch(
			(cause: unknown) => cause
		);
		expect(error).toBeInstanceOf(TypeError);
		expect(errorMessage(error)).toBe('--spec takes owner/repo#PR:path/to/file.md[@commit]');
	}
	expect(reader.head).not.toHaveBeenCalled();
	expect(reader.file).not.toHaveBeenCalled();
	record(
		'spec-word-without-pull-request-or-commit-is-rejected',
		{ spec: words },
		{ rejected: true, message: '--spec takes owner/repo#PR:path/to/file.md[@commit]' }
	);
});

test('A reader failure becomes a TypeError naming the word and the first error line', async () => {
	const word = 'acme/widgets#7:docs/spec.md';
	const messages: string[] = [];
	for (const reason of [new Error('gh: not logged in\nmore detail'), 'boom']) {
		const reader = { head: vi.fn(async () => Promise.reject(reason)), file: vi.fn() };
		const error = await collectTrackerAttachments({ spec: [word] }, reader).catch(
			(cause: unknown) => cause
		);
		expect(error).toBeInstanceOf(TypeError);
		messages.push(errorMessage(error));
	}
	expect(messages).toEqual([
		'could not read acme/widgets#7:docs/spec.md from GitHub (is gh signed in?): gh: not logged in',
		'could not read acme/widgets#7:docs/spec.md from GitHub (is gh signed in?): unknown error'
	]);
	record(
		'github-failure-is-reported-with-first-line-only',
		{ word, reasons: ['gh: not logged in\\nmore detail', 'boom'] },
		{ errors: messages }
	);
});

test('A --doc path to a .md or .txt file is read from disk', async () => {
	const dir = createTempDirectorySync('attach-');
	try {
		writeFileSync(join(dir, 'notes.md'), 'hello');
		writeFileSync(join(dir, 'todo.TXT'), 'x');
		const input = { doc: [join(dir, 'notes.md'), join(dir, 'todo.TXT')] };
		const reader = { head: vi.fn(), file: vi.fn() };
		const output = await collectTrackerAttachments(input, reader);
		expect(output).toEqual([
			{ kind: 'doc', title: 'notes.md', markdown: 'hello' },
			{ kind: 'doc', title: 'todo.TXT', markdown: 'x' }
		]);
		expect(reader.head).not.toHaveBeenCalled();
		expect(reader.file).not.toHaveBeenCalled();
		record('doc-local-file-is-read-from-disk', { doc: ['notes.md=hello', 'todo.TXT=x'] }, output);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('A local --doc must be a readable .md, .markdown or .txt file', async () => {
	const invalid = await collectTrackerAttachments({ doc: ['/some/dir/notes.pdf'] }).catch(
		(error: unknown) => error
	);
	const missing = await collectTrackerAttachments({ doc: ['/nonexistent-dir/missing.md'] }).catch(
		(error: unknown) => error
	);
	expect(invalid).toBeInstanceOf(TypeError);
	expect(errorMessage(invalid)).toBe('--doc takes a .md or .txt file, or owner/repo#PR:path');
	expect(missing).toBeInstanceOf(TypeError);
	expect(errorMessage(missing)).toBe('could not read the document missing.md');
	record(
		'doc-local-rejects-bad-extension-or-missing-file',
		{ invalid: 'notes.pdf', missing: 'missing.md' },
		{ invalid: errorMessage(invalid), missing: errorMessage(missing) }
	);
});

test('Designs are link attachments and the result lists specs, then docs, then designs', async () => {
	const input = {
		design: ['https://canvas.example.com/c/1'],
		doc: ['acme/widgets#3:plan.md'],
		spec: ['acme/widgets#7:spec.md']
	};
	const reader = { head: vi.fn(async () => 'abc1234'), file: vi.fn(async () => Buffer.from('x')) };
	const output = await collectTrackerAttachments(input, reader);
	expect(output.map(({ kind }) => kind)).toEqual(['spec', 'doc', 'design']);
	expect(output[2]).toEqual({
		kind: 'design',
		title: 'Design canvas',
		url: 'https://canvas.example.com/c/1'
	});
	record('design-urls-become-link-attachments-in-order', input, output);
});
