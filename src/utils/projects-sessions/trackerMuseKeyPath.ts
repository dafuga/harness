// @harness-uid u_xoczsl54xw
import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function trackerMuseKeyPath(home: string = homedir()): string {
	return join(home, '.config', 'muse', 'meta-api-key');
}

export function trackerMuseAuthPath(home: string = homedir()): string {
	return join(home, '.config', 'muse', 'auth.json');
}

export function trackerHasPrivateMuseKey(path: string): boolean {
	const file = lstatSync(path, { throwIfNoEntry: false });
	return Boolean(
		file?.isFile() &&
		file.size > 0 &&
		file.uid === process.getuid?.() &&
		(file.mode & 0o077) === 0 &&
		(file.mode & 0o400) !== 0
	);
}
