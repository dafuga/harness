import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** @pure Whether the path is a folder. */
export function isDir(path: string): boolean {
	return existsSync(path) && statSync(path).isDirectory();
}

export function safeRead(path: string): string | undefined {
	try {
		return existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;
	} catch {
		return undefined;
	}
}

export function walkFiles(dir: string, exts: RegExp, out: string[] = []): string[] {
	if (!isDir(dir)) return out;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) walkFiles(full, exts, out);
		else if (exts.test(entry.name)) out.push(full);
	}
	return out;
}
