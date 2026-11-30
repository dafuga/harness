import { mkdirSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import {
	missingQuotaPath,
	quotaTranscriptFiles,
	readQuotaTranscript
} from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFiles';

const unitId = 'adapter.projects-sessions-tracker-quota-usage-quota-transcript-files';
const symbol = 'quotaTranscriptFiles';

/** Resolves to the rejection reason, or fails when the promise settles without rejecting. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (error) {
		return error;
	}
	throw new Error('Expected the promise to reject');
}

/** Stable label for an observed error: its system code when present, otherwise name and message. */
function errorLabel(error: unknown): string {
	const failure = error as Error & { code?: string };
	return failure.code ?? `${failure.name}: ${failure.message}`;
}

/** Path relative to the fixture root, so recorded evidence does not embed temp directories. */
function rootRelative(root: string, paths: string[]): string[] {
	return paths.map((path) => relative(root, path));
}

test('lists only jsonl transcript files, skipping transcript_full and symlinks', async () => {
	await withTempDir('quota-files-list-', async (root) => {
		mkdirSync(join(root, 'sub'));
		writeFileSync(join(root, 'a.jsonl'), '');
		writeFileSync(join(root, 'b.json'), '');
		writeFileSync(join(root, 'transcript_full.jsonl'), '');
		writeFileSync(join(root, 'sub', 'c.jsonl'), '');
		symlinkSync(join(root, 'a.jsonl'), join(root, 'link.jsonl'));
		const files = (await quotaTranscriptFiles(root)).sort();
		expect(files).toEqual([join(root, 'a.jsonl'), join(root, 'sub', 'c.jsonl')]);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'lists-jsonl',
				evidence: 'examples-cases',
				file: 'lists-jsonl.json'
			},
			[
				{
					name: 'lists jsonl files and excludes json, transcript_full and symlinks',
					input: {
						entries: ['a.jsonl', 'b.json', 'transcript_full.jsonl', 'sub/c.jsonl', 'link.jsonl']
					},
					output: rootRelative(root, files)
				}
			]
		);
	});
});

test('walks directories four levels deep and rejects a missing root', async () => {
	await withTempDir('quota-files-depth-', async (root) => {
		mkdirSync(join(root, '1', '2', '3', '4', '5'), { recursive: true });
		writeFileSync(join(root, '1', '2', '3', '4', 'in.jsonl'), '');
		writeFileSync(join(root, '1', '2', '3', '4', '5', 'out.jsonl'), '');
		const files = await quotaTranscriptFiles(root);
		expect(files).toEqual([join(root, '1', '2', '3', '4', 'in.jsonl')]);
		const missing = await rejectionOf(quotaTranscriptFiles(join(root, 'missing')));
		expect((missing as Error & { code?: string }).code).toBe('ENOENT');
		expect(missingQuotaPath(missing as Error & { code?: string })).toBe(true);
		const denied = Object.assign(new Error('x'), { code: 'EACCES' });
		expect(missingQuotaPath(denied)).toBe(false);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'depth-limit',
				evidence: 'examples-cases',
				file: 'depth-limit.json'
			},
			[
				{
					name: 'stops descending below four directory levels',
					input: { entries: ['1/2/3/4/in.jsonl', '1/2/3/4/5/out.jsonl'] },
					output: rootRelative(root, files)
				},
				{
					name: 'rejects a missing root with ENOENT',
					input: { root: 'missing' },
					error: errorLabel(missing)
				},
				{
					name: 'treats ENOENT as a missing path',
					input: { code: 'ENOENT' },
					output: missingQuotaPath(missing as Error & { code?: string })
				},
				{
					name: 'does not treat EACCES as a missing path',
					input: { code: 'EACCES' },
					output: missingQuotaPath(denied)
				}
			]
		);
	});
});

test('reads lines across chunk boundaries and the unterminated tail', async () => {
	await withTempDir('quota-files-lines-', async (root) => {
		const path = join(root, 'transcript.jsonl');
		writeFileSync(path, 'x'.repeat(65535) + 'é-end\n\nlast');
		const lines: string[] = [];
		await readQuotaTranscript(path, 0, (line) => lines.push(line));
		expect(lines).toEqual(['x'.repeat(65535) + 'é-end', '', 'last']);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'reads-lines',
				evidence: 'examples-cases',
				file: 'reads-lines.json'
			},
			[
				{
					name: 'joins a line split by the 64 KiB chunk and keeps empty and tail lines',
					input: { file: 'transcript.jsonl', cutoff: 0 },
					output: lines
				}
			]
		);
	});
});

test('skips a transcript not modified after the cutoff', async () => {
	await withTempDir('quota-files-cutoff-', async (root) => {
		const path = join(root, 'transcript.jsonl');
		writeFileSync(path, 'a\n');
		utimesSync(path, 1000, 1000);
		const skipped: string[] = [];
		await readQuotaTranscript(path, 1000000, (line) => skipped.push(line));
		expect(skipped).toEqual([]);
		const read: string[] = [];
		await readQuotaTranscript(path, 999999, (line) => read.push(line));
		expect(read).toEqual(['a']);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'old-file-skipped',
				evidence: 'examples-cases',
				file: 'old-file-skipped.json'
			},
			[
				{
					name: 'mtime equal to the cutoff delivers no lines',
					input: { file: 'transcript.jsonl', mtimeMs: 1000000, cutoff: 1000000 },
					output: skipped
				},
				{
					name: 'mtime after the cutoff delivers the line',
					input: { file: 'transcript.jsonl', mtimeMs: 1000000, cutoff: 999999 },
					output: read
				}
			]
		);
	});
});

test('refuses oversized transcripts and symlinks before delivering lines', async () => {
	await withTempDir('quota-files-refuse-', async (root) => {
		const oversized = join(root, 'oversized.jsonl');
		writeFileSync(oversized, '');
		truncateSync(oversized, 256 * 1024 * 1024 + 1);
		const receiveOversized = vi.fn();
		const sizeError = await rejectionOf(readQuotaTranscript(oversized, 0, receiveOversized));
		expect(sizeError).toBeInstanceOf(RangeError);
		expect((sizeError as Error).message).toBe('Transcript exceeds quota scan size');
		expect(receiveOversized).not.toHaveBeenCalled();

		const target = join(root, 'target.jsonl');
		const link = join(root, 'link.jsonl');
		writeFileSync(target, 'a\n');
		symlinkSync(target, link);
		const receiveLink = vi.fn();
		const linkError = await rejectionOf(readQuotaTranscript(link, 0, receiveLink));
		expect((linkError as Error & { code?: string }).code).toBe('ELOOP');
		expect(receiveLink).not.toHaveBeenCalled();
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'size-and-symlink',
				evidence: 'examples-cases',
				file: 'size-and-symlink.json'
			},
			[
				{
					name: 'file over 256 MiB rejects with the quota scan size error',
					input: { file: 'oversized.jsonl', sizeBytes: 256 * 1024 * 1024 + 1 },
					error: errorLabel(sizeError)
				},
				{
					name: 'symlink to a normal file is refused',
					input: { file: 'link.jsonl', target: 'target.jsonl' },
					error: errorLabel(linkError)
				}
			]
		);
	});
});
