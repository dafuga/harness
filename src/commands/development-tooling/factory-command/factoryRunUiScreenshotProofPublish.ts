// Immutable PNG persistence and local proof-artifacts/index.json publication
// for verified UI build screenshots. Callers invoke this only after verify.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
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

function isSameRunBuild(existingBuildId: unknown, nextBuildId: string): boolean {
	if (typeof existingBuildId !== 'string') return false;
	if (existingBuildId === nextBuildId) return true;
	const a = existingBuildId.split(':');
	const b = nextBuildId.split(':');
	// Format: ui-build:<pin12>:<planSha12>:<codeSha12>; same pin + same planSha in same outDir = same run (repair changes codeSha12).
	return a.length === 4 && b.length === 4 && a[0] === 'ui-build' && b[0] === 'ui-build' && a[1] === b[1] && a[2] === b[2];
}

function archiveReplacedProofDir(outDir: string, now: Date): string {
	const replacedRoot = join(outDir, 'proof-artifacts-replaced');
	mkdirSync(replacedRoot, { recursive: true });
	const existingAttempts = readdirSync(replacedRoot).filter((d) => d.startsWith('attempt-')).length;
	const stamp = now.toISOString().replace(/[:.]/g, '-');
	const rel = `proof-artifacts-replaced/attempt-${existingAttempts + 1}-${stamp}`;
	renameSync(join(outDir, 'proof-artifacts'), join(outDir, rel));
	return rel;
}

/** Canonical build-run root identity: strips all trailing `resume-*` folders and keeps only `<parent>/<run>` (never absolute/home paths). */
export function canonicalProofRunRoot(outDirOrId: string): string {
	const trimmed = outDirOrId.trim();
	if (!trimmed) return 'run';
	if (!/[\\/]/.test(trimmed)) return trimmed;
	const parts = trimmed.replace(/\\/g, '/').replace(/\/+$/, '').split('/').filter(Boolean);
	while (parts.length > 0 && /^resume-/i.test(parts[parts.length - 1])) parts.pop();
	if (parts.length >= 2) return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
	return parts[0] ?? 'run';
}

function handleExistingIndex(
	indexPath: string,
	outDir: string,
	expected: { buildId: string; projectId: string; runId: string; entries: UiScreenshotRecord[] },
	replaceSameRun: boolean,
	now: Date
): { identical: boolean; replacedProofs: string[] } {
	let existing: unknown;
	try {
		existing = JSON.parse(readFileSync(indexPath, 'utf8'));
	} catch {
		fail('mismatched screenshot proof: unreadable artifact index');
	}
	if (!isRecord(existing)) fail('mismatched screenshot proof: artifact index already published differently');
	if (
		existing['buildId'] === expected.buildId &&
		existing['projectId'] === expected.projectId &&
		isDeepStrictEqual(existing['entries'], expected.entries)
	) {
		return { identical: true, replacedProofs: [] };
	}
	const existingRunId =
		typeof existing['runId'] === 'string' && existing['runId'].trim()
			? canonicalProofRunRoot(existing['runId'])
			: canonicalProofRunRoot(outDir);
	if (
		!replaceSameRun ||
		existingRunId !== expected.runId ||
		existing['projectId'] !== expected.projectId ||
		!isSameRunBuild(existing['buildId'], expected.buildId)
	) {
		fail('mismatched screenshot proof: artifact index already published differently');
	}
	const prev = Array.isArray(existing['replacedProofs'])
		? (existing['replacedProofs'] as unknown[]).filter((x): x is string => typeof x === 'string')
		: [];
	const archivedRel = archiveReplacedProofDir(outDir, now);
	return { identical: false, replacedProofs: [...prev, archivedRel] };
}

/**
 * Publish copied PNGs and index.json under proof-artifacts/. Existing
 * artifacts are immutable: identical bytes stay, different runs refuse, and
 * a new attempt of the same run archives the entire old proof-artifacts/ dir
 * under proof-artifacts-replaced/ before publishing a fresh complete set.
 */
export function publishUiScreenshotIndex(
	input: UiScreenshotPublishInput
): UiScreenshotPublishedIndex {
	const now = input.now ?? new Date();
	const entries = planEntries(input.records);
	const originals = new Map(entries.map((entry, i) => [entry, input.records[i].path]));
	const indexPath = join(input.outDir, UI_SCREENSHOT_INDEX_PATH);
	const runId = canonicalProofRunRoot((typeof input.runId === 'string' && input.runId.trim()) || input.outDir);
	let replacedProofs: string[] = [];
	if (lstatSync(indexPath, { throwIfNoEntry: false }) !== undefined) {
		const res = handleExistingIndex(
			indexPath,
			input.outDir,
			{ buildId: input.buildId, projectId: input.projectId, runId, entries },
			input.replaceSameRun === true,
			now
		);
		if (res.identical) return { indexPath: UI_SCREENSHOT_INDEX_PATH, entries };
		replacedProofs = res.replacedProofs;
	}
	const index = {
		schemaVersion: 1,
		buildId: input.buildId,
		projectId: input.projectId,
		runId,
		publishedAt: now.toISOString(),
		...(replacedProofs.length ? { replacedProofs } : {}),
		entries
	};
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
