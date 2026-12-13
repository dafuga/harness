// Immutable PNG persistence and local proof-artifacts/index.json publication
// for verified UI build screenshots. Callers invoke this only after verify.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type {
	UiScreenshotPublishInput,
	UiScreenshotPublishedIndex,
	UiScreenshotRecord
} from './factoryRunUiScreenshotProof.types';

export const UI_SCREENSHOT_INDEX_PATH = 'proof-artifacts/index.json';

const shaOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function fail(reason: string): never {
	throw Object.assign(new Error('TEST_FACTORY_FAILED: ' + reason), { code: 'TEST_FACTORY_FAILED' });
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeSegment(value: string) {
	return /^[A-Za-z0-9][\w.-]*$/.test(value) && !value.includes('..');
}

/** Normalize a state label (e.g. "pending approval") into a safe artifact path segment. */
export function uiScreenshotStateSegment(state: string): string {
	const segment = state.trim().replace(/\s+/g, '-');
	if (!safeSegment(segment))
		fail('mismatched screenshot proof: unsafe artifact state segment ' + state);
	return segment;
}

function writeImmutable(path: string, bytes: Buffer) {
	try {
		writeFileSync(path, bytes, { flag: 'wx' });
	} catch (error) {
		if ((error as NodeJS.ErrnoException)?.code !== 'EEXIST') throw error;
		const existing = readFileSync(path);
		if (shaOf(existing) !== shaOf(bytes))
			fail('mismatched screenshot proof: immutable artifact differs at ' + basename(path));
	}
}

function planEntries(records: UiScreenshotRecord[]) {
	const seen = new Set<string>();
	return records.map((record) => {
		if (!safeSegment(record.targetId))
			fail('mismatched screenshot proof: unsafe artifact segment for ' + record.targetId);
		const segment = uiScreenshotStateSegment(record.state);
		const path = `proof-artifacts/${record.targetId}/${segment}/${record.viewport}.png`;
		if (seen.has(path))
			fail('mismatched screenshot proof: duplicate artifact path ' + path);
		seen.add(path);
		return { ...record, path };
	});
}

function verifyExistingIndex(
	indexPath: string,
	expected: { buildId: string; projectId: string; entries: UiScreenshotRecord[] }
) {
	let existing: unknown;
	try {
		existing = JSON.parse(readFileSync(indexPath, 'utf8'));
	} catch {
		fail('mismatched screenshot proof: unreadable artifact index');
	}
	if (
		!isRecord(existing) ||
		existing['buildId'] !== expected.buildId ||
		existing['projectId'] !== expected.projectId ||
		!isDeepStrictEqual(existing['entries'], expected.entries)
	)
		fail('mismatched screenshot proof: artifact index already published differently');
}

/**
 * Publish copied PNGs and index.json under proof-artifacts/. Existing
 * artifacts are immutable: identical bytes stay, different bytes refuse.
 * The index is written last; callers run this only after verification.
 */
export function publishUiScreenshotIndex(
	input: UiScreenshotPublishInput
): UiScreenshotPublishedIndex {
	const entries = planEntries(input.records);
	const originals = new Map(entries.map((entry, i) => [entry, input.records[i].path]));
	const index = {
		schemaVersion: 1,
		buildId: input.buildId,
		projectId: input.projectId,
		publishedAt: (input.now ?? new Date()).toISOString(),
		entries
	};
	const indexPath = join(input.outDir, UI_SCREENSHOT_INDEX_PATH);
	if (lstatSync(indexPath, { throwIfNoEntry: false }) !== undefined) {
		verifyExistingIndex(indexPath, index);
		return { indexPath: UI_SCREENSHOT_INDEX_PATH, entries };
	}
	for (const entry of entries) {
		const original = join(input.outDir, ...(originals.get(entry) ?? '').split('/'));
		const dest = join(input.outDir, ...entry.path.split('/'));
		mkdirSync(join(dest, '..'), { recursive: true });
		writeImmutable(dest, readFileSync(original));
	}
	mkdirSync(join(input.outDir, 'proof-artifacts'), { recursive: true });
	writeImmutable(indexPath, Buffer.from(JSON.stringify(index, null, 2) + '\n', 'utf8'));
	return { indexPath: UI_SCREENSHOT_INDEX_PATH, entries };
}
