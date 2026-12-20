// @harness-uid u_bl6xl2h4a3
import { constants } from 'node:fs';
import { open, opendir, stat as statPath } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerTranscriptMatches } from './trackerTranscriptPatterns';
import { recordTrackerTranscriptExposure } from './trackerTranscriptExposure';
import { trackerTranscriptCursor } from './trackerTranscriptRecords';
import type {
	FileStamp,
	ScanCache,
	ScanWindowContext,
	ScanWindowTarget
} from './trackerTranscriptScan.types';

const windowBytes = 128 * 1024;
const overlapBytes = 1024;
const awsPrefixBytes = 64;
const launchHeaderBytes = 512 * 1024;
const windowsPerTick = 16;
const marker = 'tracker_secret_scan_started';
const transcriptName = /(?:^|[-/])([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.jsonl$/iu;

const sameStamp = (a: FileStamp | undefined, b: FileStamp) =>
	a?.ino === b.ino && a.mtimeMs === b.mtimeMs && a.size === b.size;

/** Process bounded windows of new transcript bytes and keep cursors in local Tracker metadata. */
export function trackerTranscriptScan(
	store: TrackerPersistenceService,
	roots: readonly string[],
	now: () => number
) {
	const cache: ScanCache = { checked: new Map(), launchItems: new Map() };
	return async (signal: AbortSignal) => {
		const started = Number(store.getMeta(marker) ?? now());
		if (store.getMeta(marker) == null) store.writeMeta({ [marker]: String(started) });
		let remaining = windowsPerTick;
		for (const root of new Set(roots)) {
			for await (const file of transcriptFiles(root, 0, started)) {
				signal.throwIfAborted();
				if (await scanTranscript(store, file, { started, now: now() }, cache)) remaining--;
				if (!remaining) return;
			}
		}
	};
}

const skipDir = (parent: string, name: string, minDateMs?: number) =>
	minDateMs !== undefined && isPastDateDir(parent, name, minDateMs);

export async function* transcriptFiles(
	directory: string,
	depth = 0,
	minDateMs?: number
): AsyncGenerator<string> {
	if (depth > 4) return;
	try {
		for await (const entry of await opendir(directory)) {
			const path = join(directory, entry.name);
			if (entry.isDirectory() && !skipDir(directory, entry.name, minDateMs))
				yield* transcriptFiles(path, depth + 1, minDateMs);
			if (entry.isFile() && transcriptName.test(entry.name)) yield path;
		}
	} catch (error) {
		if (!isMissing(error)) throw error;
	}
}

function isPastDateDir(parent: string, name: string, minDateMs: number): boolean {
	const margin = 86_400_000;
	if (/^\d{4}$/.test(name)) return Date.UTC(Number(name) + 1, 0, 1) + margin <= minDateMs;
	const parts = parent.split(/[\\/]/);
	const prev = parts.at(-1) ?? '';
	if (/^\d{4}$/.test(prev) && /^(0[1-9]|1[0-2])$/.test(name))
		return Date.UTC(Number(prev), Number(name), 1) + margin <= minDateMs;
	const year = parts.at(-2) ?? '';
	if (
		/^\d{4}$/.test(year) &&
		/^(0[1-9]|1[0-2])$/.test(prev) &&
		/^(0[1-9]|[12]\d|3[01])$/.test(name)
	)
		return Date.UTC(Number(year), Number(prev) - 1, Number(name) + 1) + margin <= minDateMs;
	return false;
}

async function openFreshTranscript(
	path: string,
	started: number,
	checked: Map<string, FileStamp>
): Promise<FileHandle | undefined> {
	const precheck = await statPath(path).catch((error: unknown) => {
		if (isMissing(error)) return undefined;
		throw error;
	});
	if (!precheck?.isFile() || sameStamp(checked.get(path), precheck)) return undefined;
	if (precheck.mtimeMs < started) {
		checked.set(path, fileStamp(precheck));
		return undefined;
	}
	return open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(
		(error: unknown) => {
			if (isMissing(error)) return undefined;
			throw error;
		}
	);
}

const fileStamp = ({ ino, mtimeMs, size }: FileStamp): FileStamp => ({ ino, mtimeMs, size });

async function scanTranscript(
	store: TrackerPersistenceService,
	path: string,
	{ started, now }: { started: number; now: number },
	cache: ScanCache
): Promise<boolean> {
	const session = transcriptName.exec(basename(path))?.[1];
	if (!session) return false;
	const file = await openFreshTranscript(path, started, cache.checked);
	if (!file) return false;
	try {
		const stat = await file.stat();
		if (!stat.isFile() || stat.mtimeMs < started) return false;
		const { dev, ino, size } = stat;
		const stamp = fileStamp(stat);
		const found = { path, session, dev, ino };
		const { identity, key, cursor } = await trackerTranscriptCursor(store, file, found);
		if (cursor && size === cursor) {
			cache.checked.set(path, stamp);
			return false;
		}
		const offset = Math.max(0, cursor > size ? 0 : cursor - overlapBytes);
		const target = { session, identity, key, offset, launchKey: `${path}:${ino}` };
		const nextCursor = await scanWindow(file, target, {
			store,
			now,
			launchItems: cache.launchItems
		});
		if (nextCursor === size) cache.checked.set(path, stamp);
		return nextCursor > offset;
	} finally {
		await file.close();
	}
}

async function scanWindow(
	file: FileHandle,
	{ session, identity, key, offset, launchKey }: ScanWindowTarget,
	{ store, now, launchItems }: ScanWindowContext
): Promise<number> {
	const buffer = Buffer.alloc(windowBytes);
	const { bytesRead } = await file.read(buffer, 0, buffer.length, offset);
	try {
		const itemId = await cachedLauncherItem(file, launchKey, launchItems);
		for (const hit of trackerTranscriptMatches(buffer.subarray(0, bytesRead), offset)) {
			// The prior window saw the full key and the byte before it.
			if (hit.type === 'OpenAI API key' && offset && hit.byte === offset) continue;
			// The prior window saw this key ID with its full query-parameter prefix and record.
			if (hit.type === 'AWS access key ID' && offset && hit.byte - offset < awsPrefixBytes)
				continue;
			recordTrackerTranscriptExposure(store, { ...hit, session, identity, itemId }, now);
		}
		const end = offset + bytesRead;
		store.writeMeta({ [key]: String(end) });
		return end;
	} finally {
		buffer.fill(0);
	}
}

async function cachedLauncherItem(
	file: FileHandle,
	key: string,
	cache: Map<string, string | undefined>
): Promise<string | undefined> {
	if (cache.has(key)) return cache.get(key);
	const head = Buffer.alloc(launchHeaderBytes);
	try {
		const { bytesRead } = await file.read(head, 0, head.length, 0);
		const itemId = launcherItem(head.subarray(0, bytesRead));
		if (itemId !== undefined || bytesRead >= launchHeaderBytes) cache.set(key, itemId);
		return itemId;
	} finally {
		head.fill(0);
	}
}

function launcherItem(bytes: Buffer): string | undefined {
	return /Read your brief at [^"\r\n]{1,1024}\/brief\.md and do that work\. Your tracker item is ([a-z0-9]{10})\./u.exec(
		bytes.toString('utf8')
	)?.[1];
}

function isMissing(error: unknown): boolean {
	return (
		error instanceof Error &&
		'code' in error &&
		['ENOENT', 'ELOOP', 'ENOTDIR'].includes(String(error.code))
	);
}
