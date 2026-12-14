// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import type { FileHandle } from 'node:fs/promises';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerSecretTypes, trackerTranscriptDigest } from './trackerTranscriptPatterns';
import type { TrackerTranscriptFile } from './trackerTranscriptExposure.types';

/** How far an earlier boot's device number can be from today's. */
const deviceSpan = 64;
/** Enough bytes from a reported position to hold the value that was there. */
const valueBytes = 1024;

/** The local record that this session's value was reported. It holds a digest, never the value. */
export function trackerReportedValueKey(session: string, type: string, digest: string): string {
	return 'tracker_secret_value:' + hash(JSON.stringify([session, type, digest]));
}

/**
 * Where reading a transcript resumes. Earlier releases also keyed these records on the device
 * number, which macOS can change at a reboot. The furthest position any of them reached is
 * taken over, with each value whose report was answered.
 */
export async function trackerTranscriptCursor(
	store: TrackerPersistenceService,
	file: FileHandle,
	{ path, dev, ino, session }: TrackerTranscriptFile
) {
	const identity = hash(JSON.stringify([path, ino]));
	const key = 'tracker_secret_scan:' + identity;
	const saved = store.getMeta(key);
	if (saved != null) return { identity, key, cursor: Number(saved) };
	let cursor: number | undefined;
	for (let device = Math.max(0, dev - deviceSpan); device <= dev + deviceSpan; device++) {
		const earlier = hash(JSON.stringify([path, device, ino]));
		const position = store.getMeta('tracker_secret_scan:' + earlier);
		if (position == null) continue;
		cursor = Math.max(cursor ?? 0, Number(position));
		for (const report of answeredReports(store, earlier))
			await rememberValue(store, file, session, report);
	}
	if (cursor !== undefined) store.writeMeta({ [key]: String(cursor) });
	return { identity, key, cursor: cursor ?? 0 };
}

/** Reports whose rotation item is done. */
function answeredReports(store: TrackerPersistenceService, identity: string) {
	const items = new TrackerItemReadRepository(store.database);
	return trackerSecretTypes.flatMap((type) => {
		const event = hash(identity + ':' + type);
		const byte = store.getMeta('tracker_secret_report:' + event);
		if (byte == null) return [];
		const rotation = trackerStoredItem(items, event.slice(0, 10));
		return rotation?.status === 'done' ? [{ type, byte: Number(byte) }] : [];
	});
}

export function trackerStoredItem(items: TrackerItemReadRepository, id?: string) {
	if (!id) return undefined;
	try {
		return items.getStored(id);
	} catch {
		return undefined;
	}
}

async function rememberValue(
	store: TrackerPersistenceService,
	file: FileHandle,
	session: string,
	{ type, byte }: { type: string; byte: number }
) {
	const bytes = Buffer.alloc(valueBytes);
	try {
		const { bytesRead } = await file.read(bytes, 0, bytes.length, byte);
		const digest = trackerTranscriptDigest(bytes.subarray(0, bytesRead), type);
		if (digest) store.writeMeta({ [trackerReportedValueKey(session, type, digest)]: '1' });
	} finally {
		bytes.fill(0);
	}
}

function hash(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}
