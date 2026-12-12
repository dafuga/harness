// @harness-uid u_x6yqp44rc7
import { randomUUID } from 'node:crypto';
import {
	chmodSync,
	lstatSync,
	mkdirSync,
	openSync,
	closeSync,
	readFileSync,
	realpathSync,
	renameSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { XFeedError } from './XFeedError';

function unavailable(): never {
	throw new XFeedError('unavailable', 'Private X feed state is unavailable.');
}

function privateDirectory(path: string): string {
	const parent = dirname(path);
	const entry = lstatSync(path, { throwIfNoEntry: false });
	if (!entry) {
		privateDirectory(parent);
		mkdirSync(path, { mode: 0o700, recursive: true });
	}
	const actual = realpathSync(path);
	for (let cursor = actual; ; cursor = dirname(cursor)) {
		if (lstatSync(join(cursor, '.git'), { throwIfNoEntry: false })) unavailable();
		if (cursor === dirname(cursor)) break;
	}
	return actual;
}

function statePath(directory: string, name: string): string {
	const path = join(directory, name);
	const entry = lstatSync(path, { throwIfNoEntry: false });
	if (entry) {
		if (!entry.isFile() || entry.nlink !== 1 || entry.uid !== process.getuid?.()) unavailable();
		if ((entry.mode & 0o777) !== 0o600) chmodSync(path, 0o600);
	}
	return path;
}

/** Read one private JSON record, distinguishing a missing record from invalid JSON. */
export function readState(directory: string, name: string): unknown {
	try {
		const path = statePath(directory, name);
		if (!lstatSync(path, { throwIfNoEntry: false })) return undefined;
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch (error) {
		if (error instanceof SyntaxError) return null;
		return unavailable();
	}
}

/** Publish complete records by exclusive temporary creation and same-directory rename. */
export function writeState(directory: string, name: string, value: object): void {
	const temp = join(directory, randomUUID());
	try {
		const path = statePath(directory, name);
		writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
		renameSync(temp, path);
	} catch {
		unavailable();
	}
}

async function acquire(directory: string): Promise<string> {
	const path = join(directory, 'refresh.lock');
	for (let attempt = 0; attempt < 2100; attempt++) {
		try {
			closeSync(openSync(path, 'wx', 0o600));
			return path;
		} catch (error) {
			if ((error as { code?: string }).code !== 'EEXIST') unavailable();
			await pause(100);
		}
	}
	throw new XFeedError('cooldown', 'X feed refresh is busy.');
}

/** Serialize CLI and broker readers without taking over another process's lock. */
export async function withFeedLock<T>(
	stateDir: string | undefined,
	read: (directory: string) => Promise<T>
): Promise<T> {
	let directory: string;
	try {
		const path = resolve(stateDir ?? join(homedir(), '.harness', 'x-feed'));
		directory = privateDirectory(path);
		const entry = lstatSync(path);
		if (!entry.isDirectory() || entry.uid !== process.getuid?.() || entry.mode & 0o077)
			unavailable();
	} catch {
		return unavailable();
	}
	const lock = await acquire(directory);
	try {
		return await read(directory);
	} finally {
		try {
			unlinkSync(lock);
		} catch {
			unavailable();
		}
	}
}
