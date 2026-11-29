import { constants } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Dirent } from 'node:fs';

const maxBytes = 256 * 1024 * 1024;

export async function quotaTranscriptFiles(root: string, depth = 0): Promise<string[]> {
	const entries = await readdir(root, { withFileTypes: true });
	return (await Promise.all(entries.map((entry) => transcriptEntry(root, depth, entry)))).flat();
}

async function transcriptEntry(root: string, depth: number, entry: Dirent): Promise<string[]> {
	const path = join(root, entry.name);
	if (entry.isDirectory() && depth < 4) return quotaTranscriptFiles(path, depth + 1);
	if (entry.isFile() && /\.jsonl$/.test(entry.name)) return [path];
	return [];
}

export async function readQuotaTranscript(
	path: string,
	cutoff: number,
	receive: (line: string) => void
) {
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const stat = await file.stat();
		if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.mtimeMs <= cutoff) return;
		if (stat.size > maxBytes) throw new RangeError('Transcript exceeds quota scan size');
		for await (const line of file.readLines({ autoClose: false })) receive(line);
	} finally {
		await file.close();
	}
}

export function missingQuotaPath(error: unknown) {
	return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}
