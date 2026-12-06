import { afterAll, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdir, rm, symlink, truncate, utimes, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import {
	missingQuotaPath,
	quotaTranscriptFiles,
	readQuotaTranscript
} from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFiles';
import { createTempDirectory } from '../support/temporary';

const unitId = 'adapter.projects-sessions-tracker-quota-usage-quota-transcript-files';
const symbol = 'quotaTranscriptFiles';
const roots: string[] = [];

async function tempRoot() {
	const root = await createTempDirectory('quota-transcript-files-');
	roots.push(root);
	return root;
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId,
			symbol,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

afterAll(async () => {
	await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

test('lists jsonl files, excluding transcript_full and symlinks', async () => {
	const root = await tempRoot();
	await writeFile(join(root, 'a.jsonl'), 'a\n');
	await writeFile(join(root, 'b.json'), 'b\n');
	await writeFile(join(root, 'transcript_full.jsonl'), 't\n');
	await mkdir(join(root, 'sub'));
	await writeFile(join(root, 'sub', 'c.jsonl'), 'c\n');
	await symlink(join(root, 'a.jsonl'), join(root, 'link.jsonl'));
	const found = await quotaTranscriptFiles(root);
	expect(found.sort()).toEqual([join(root, 'a.jsonl'), join(root, 'sub', 'c.jsonl')].sort());
	record('lists-jsonl', [
		{
			name: 'jsonl files in nested dirs only',
			input: { root: 'temp-root' },
			output: found.map((path) => relative(root, path)).sort()
		}
	]);
});

test('walks four directory levels deep only', async () => {
	const root = await tempRoot();
	await mkdir(join(root, '1', '2', '3', '4', '5'), { recursive: true });
	await writeFile(join(root, '1', '2', '3', '4', 'in.jsonl'), 'in\n');
	await writeFile(join(root, '1', '2', '3', '4', '5', 'out.jsonl'), 'out\n');
	expect(await quotaTranscriptFiles(root)).toEqual([join(root, '1', '2', '3', '4', 'in.jsonl')]);
	const error = await quotaTranscriptFiles(join(root, 'missing')).catch((caught) => caught);
	expect(error.code).toBe('ENOENT');
	expect(missingQuotaPath(error)).toBe(true);
	expect(missingQuotaPath(Object.assign(new Error('x'), { code: 'EACCES' }))).toBe(false);
	record('depth-limit', [
		{
			name: 'file at depth four listed, depth five skipped',
			input: { root: 'temp-root' },
			output: [relative(root, join(root, '1', '2', '3', '4', 'in.jsonl'))]
		},
		{
			name: 'missing root rejects with ENOENT',
			input: { root: 'temp-root/missing' },
			error: error.code
		}
	]);
});

test('joins chunk-split lines and the unterminated tail', async () => {
	const root = await tempRoot();
	const path = join(root, 'split.jsonl');
	await writeFile(path, 'x'.repeat(65535) + 'é-end\n\nlast');
	const lines: string[] = [];
	await readQuotaTranscript(path, 0, (line) => lines.push(line));
	expect(lines).toEqual(['x'.repeat(65535) + 'é-end', '', 'last']);
	record('reads-lines', [
		{
			name: 'lines joined across the 64 KiB chunk boundary',
			input: { cutoff: 0 },
			output: lines.map((line) => ({ length: line.length, tail: line.slice(-8) }))
		}
	]);
});

test('skips a file not modified after the cutoff', async () => {
	const root = await tempRoot();
	const path = join(root, 'old.jsonl');
	await writeFile(path, 'a\n');
	await utimes(path, 1000, 1000);
	const skipped = vi.fn();
	await readQuotaTranscript(path, 1000000, skipped);
	expect(skipped).not.toHaveBeenCalled();
	const received = vi.fn();
	await readQuotaTranscript(path, 999999, received);
	expect(received).toHaveBeenCalledTimes(1);
	expect(received).toHaveBeenCalledWith('a');
	record('old-file-skipped', [
		{ name: 'cutoff equal to mtime skips', input: { cutoff: 1000000 }, output: null },
		{ name: 'cutoff before mtime delivers line', input: { cutoff: 999999 }, output: ['a'] }
	]);
});

test('refuses oversized files and symlinks', async () => {
	const root = await tempRoot();
	const big = join(root, 'big.jsonl');
	await writeFile(big, '');
	await truncate(big, 256 * 1024 * 1024 + 1);
	const bigReceive = vi.fn();
	await expect(readQuotaTranscript(big, 0, bigReceive)).rejects.toThrow(
		'Transcript exceeds quota scan size'
	);
	expect(bigReceive).not.toHaveBeenCalled();
	const target = join(root, 'target.jsonl');
	const link = join(root, 'link.jsonl');
	await writeFile(target, 'a\n');
	await symlink(target, link);
	const error = await readQuotaTranscript(link, 0, vi.fn()).catch((caught) => caught);
	expect(error.code).toBe('ELOOP');
	record('size-and-symlink', [
		{
			name: 'oversized file rejects with RangeError',
			input: { bytes: 256 * 1024 * 1024 + 1 },
			error: 'Transcript exceeds quota scan size'
		},
		{ name: 'symlink rejects with ELOOP', input: { symlink: true }, error: error.code }
	]);
});
