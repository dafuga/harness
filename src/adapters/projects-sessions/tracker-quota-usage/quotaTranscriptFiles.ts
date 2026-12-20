// @harness-uid u_thrlgr4nxc
import { constants } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import type { FileHandle } from 'node:fs/promises';

const maxBytes = 256 * 1024 * 1024;
const chunkBytes = 64 * 1024;

async function listEntries(root: string, signal?: AbortSignal) {
	signal?.throwIfAborted();
	const entries = await readdir(root, { withFileTypes: true });
	signal?.throwIfAborted();
	return entries;
}

export async function quotaTranscriptFiles(
	root: string,
	depth = 0,
	signal?: AbortSignal
): Promise<string[]> {
	// Large provider roots can contain hundreds of thousands of directories.
	// Walk depth first so the scan never floods the host I/O queue.
	const entries = await listEntries(root, signal);
	const files: string[] = [];
	for (const entry of entries) {
		const path = join(root, entry.name);
		if (entry.isDirectory() && depth < 4) {
			for (const file of await quotaTranscriptFiles(path, depth + 1, signal)) files.push(file);
		}
		if (entry.isFile() && /\.jsonl$/.test(entry.name) && entry.name !== 'transcript_full.jsonl')
			files.push(path);
	}
	return files;
}

export async function readQuotaTranscript(
	path: string,
	cutoff: number,
	receive: (line: string) => void,
	signal?: AbortSignal
) {
	signal?.throwIfAborted();
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const stat = await file.stat();
		if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.mtimeMs <= cutoff) return;
		if (stat.size > maxBytes) throw new RangeError('Transcript exceeds quota scan size');
		await readLines(file, receive, signal);
	} finally {
		await file.close();
	}
}

/** Bun 1.2.18, which builds the installed Tracker, has no FileHandle.readLines. */
async function readLines(file: FileHandle, receive: (line: string) => void, signal?: AbortSignal) {
	const buffer = Buffer.alloc(chunkBytes);
	const decoder = new StringDecoder('utf8');
	let partial = '';
	for (;;) {
		signal?.throwIfAborted();
		const { bytesRead } = await file.read(buffer, 0, chunkBytes, null);
		signal?.throwIfAborted();
		if (!bytesRead) break;
		const lines = decoder.write(buffer.subarray(0, bytesRead)).split('\n');
		lines[0] = partial + lines[0];
		partial = lines.pop() ?? '';
		for (const line of lines) receive(line);
	}
	partial += decoder.end();
	if (partial) receive(partial);
}

export function missingQuotaPath(error: Error & { code?: string }) {
	return error.code === 'ENOENT';
}
