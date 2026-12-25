// @harness-uid u_thrlgr4nxc
import { constants } from 'node:fs';
import { open, readdir, stat as statPath } from 'node:fs/promises';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import type { FileHandle } from 'node:fs/promises';
import type { QuotaTranscriptFileStamp } from './readQuotaTranscriptUsage.types';

const maxBytes = 256 * 1024 * 1024;
const chunkBytes = 64 * 1024;
const maxLineBytes = 2 * 1024 * 1024;
const dateDirMarginMs = 86_400_000;

export interface QuotaIncrementalReadOptions {
	cutoff: number;
	cached?: { stamp: QuotaTranscriptFileStamp; offset: number; partial: string };
	signal?: AbortSignal;
}

export type QuotaIncrementalReadResult =
	| { status: 'stale' | 'unchanged' }
	| {
			status: 'read';
			stamp: QuotaTranscriptFileStamp;
			offset: number;
			partial: string;
			reset: boolean;
	  };

async function listEntries(root: string, signal?: AbortSignal) {
	signal?.throwIfAborted();
	const entries = await readdir(root, { withFileTypes: true });
	signal?.throwIfAborted();
	return entries;
}

function isPastQuotaDateDir(parent: string, name: string, cutoff: number): boolean {
	if (/^\d{4}$/.test(name)) return Date.UTC(Number(name) + 1, 0, 1) + dateDirMarginMs <= cutoff;
	const parts = parent.split(/[\\/]/);
	const prev = parts.at(-1) ?? '';
	if (/^\d{4}$/.test(prev) && /^(0[1-9]|1[0-2])$/.test(name))
		return Date.UTC(Number(prev), Number(name), 1) + dateDirMarginMs <= cutoff;
	const year = parts.at(-2) ?? '';
	if (
		/^\d{4}$/.test(year) &&
		/^(0[1-9]|1[0-2])$/.test(prev) &&
		/^(0[1-9]|[12]\d|3[01])$/.test(name)
	)
		return Date.UTC(Number(year), Number(prev) - 1, Number(name) + 1) + dateDirMarginMs <= cutoff;
	return false;
}

function shouldWalkDir(
	entry: { isDirectory(): boolean; name: string },
	depth: number,
	root: string,
	cutoff?: number
) {
	if (!entry.isDirectory() || depth >= 4) return false;
	return cutoff === undefined || !isPastQuotaDateDir(root, entry.name, cutoff);
}

const isQuotaJsonl = (entry: { isFile(): boolean; name: string }) =>
	entry.isFile() && /\.jsonl$/.test(entry.name) && entry.name !== 'transcript_full.jsonl';

export async function quotaTranscriptFiles(
	root: string,
	depth = 0,
	signal?: AbortSignal,
	cutoff?: number
): Promise<string[]> {
	// Large provider roots can contain hundreds of thousands of directories.
	// Walk depth first and skip expired YYYY/MM/DD date folders before listing them.
	const entries = await listEntries(root, signal);
	const files: string[] = [];
	for (const entry of entries) {
		const path = join(root, entry.name);
		if (shouldWalkDir(entry, depth, root, cutoff)) {
			for (const file of await quotaTranscriptFiles(path, depth + 1, signal, cutoff))
				files.push(file);
		}
		if (isQuotaJsonl(entry)) files.push(path);
	}
	return files;
}

const sameStamp = (a: QuotaTranscriptFileStamp, b: QuotaTranscriptFileStamp) =>
	a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs;

const isFreshOwnedFile = (
	stat: { isFile(): boolean; uid: number; mtimeMs: number },
	cutoff: number
) => stat.isFile() && stat.uid === process.getuid?.() && stat.mtimeMs > cutoff;

function incrementalStart(
	stat: { ino: number; size: number },
	cached?: QuotaIncrementalReadOptions['cached']
) {
	if (cached?.stamp.ino === stat.ino && stat.size >= cached.offset)
		return { startOffset: cached.offset, initialPartial: cached.partial, reset: false };
	return { startOffset: 0, initialPartial: '', reset: true };
}

export async function readQuotaTranscript(
	path: string,
	options: QuotaIncrementalReadOptions,
	receive: (line: string) => void
): Promise<QuotaIncrementalReadResult> {
	const { cutoff, cached, signal } = options;
	signal?.throwIfAborted();
	const precheck = await statPath(path);
	if (!isFreshOwnedFile(precheck, cutoff)) return { status: 'stale' };
	if (cached && sameStamp(cached.stamp, precheck)) return { status: 'unchanged' };
	signal?.throwIfAborted();
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const stat = await file.stat();
		if (!isFreshOwnedFile(stat, cutoff)) return { status: 'stale' };
		if (stat.size > maxBytes) throw new RangeError('Transcript exceeds quota scan size');
		const { startOffset, initialPartial, reset } = incrementalStart(stat, cached);
		const { offset, partial } = await readLinesFrom(
			file,
			{ startOffset, initialPartial, signal },
			receive
		);
		return {
			status: 'read',
			stamp: { ino: stat.ino, size: stat.size, mtimeMs: stat.mtimeMs },
			offset,
			partial,
			reset
		};
	} finally {
		await file.close();
	}
}

/** Bun 1.2.18, which builds the installed Tracker, has no FileHandle.readLines. */
async function readLinesFrom(
	file: FileHandle,
	{
		startOffset,
		initialPartial,
		signal
	}: { startOffset: number; initialPartial: string; signal?: AbortSignal },
	receive: (line: string) => void
): Promise<{ offset: number; partial: string }> {
	const buffer = Buffer.alloc(chunkBytes);
	const decoder = new StringDecoder('utf8');
	let position = startOffset;
	let partial = initialPartial;
	let oversized = false;
	for (;;) {
		signal?.throwIfAborted();
		const { bytesRead } = await file.read(buffer, 0, chunkBytes, position);
		signal?.throwIfAborted();
		if (!bytesRead) break;
		position += bytesRead;
		const lines = decoder.write(buffer.subarray(0, bytesRead)).split('\n');
		({ partial, oversized } = emitChunkLines(lines, { partial, oversized }, receive));
	}
	partial += decoder.end();
	if (!oversized && partial && partial.length <= maxLineBytes) {
		if (partial.trimEnd().endsWith('}')) receive(partial);
		else position -= Math.min(Buffer.byteLength(partial, 'utf8'), position - startOffset);
	}
	return { offset: position, partial: '' };
}

function emitChunkLines(
	lines: string[],
	state: { partial: string; oversized: boolean },
	receive: (line: string) => void
): { partial: string; oversized: boolean } {
	let { partial, oversized } = state;
	if (lines.length === 1) {
		if (oversized) return { partial: '', oversized: true };
		partial += lines[0];
		return partial.length > maxLineBytes
			? { partial: '', oversized: true }
			: { partial, oversized: false };
	}
	if (!oversized) {
		const first = partial + lines[0];
		if (first.length <= maxLineBytes) receive(first);
	}
	const last = lines.pop() ?? '';
	for (let i = 1; i < lines.length; i++) {
		if (lines[i].length <= maxLineBytes) receive(lines[i]);
	}
	return last.length > maxLineBytes
		? { partial: '', oversized: true }
		: { partial: last, oversized: false };
}

export function missingQuotaPath(error: Error & { code?: string }) {
	return error.code === 'ENOENT';
}
