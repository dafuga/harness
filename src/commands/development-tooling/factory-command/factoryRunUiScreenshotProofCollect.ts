// Capture sidecar collection, plan state extraction and identity helpers
// for UI screenshot proof verification.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { UI_PART_TRANSPORT_HOST } from './factoryRunUiPartTransport';
import type {
	UiScreenshotRecord,
	UiScreenshotViewport
} from './factoryRunUiScreenshotProof.types';

export const UI_SCREENSHOT_VIEWPORTS: readonly UiScreenshotViewport[] = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone', width: 390, height: 844 }
] as const;
export const UI_SCREENSHOT_HOST = UI_PART_TRANSPORT_HOST;

function fail(reason: string): never {
	throw Object.assign(new Error('TEST_FACTORY_FAILED: ' + reason), { code: 'TEST_FACTORY_FAILED' });
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function textOf(value: unknown) {
	return typeof value === 'string' ? value : '';
}

export function uiScreenshotViewportForSize(width: number, height: number) {
	return UI_SCREENSHOT_VIEWPORTS.find((v) => v.width === width && v.height === height)?.name;
}

export function uiScreenshotTargetKind(target: string): 'page' | 'component' {
	return /(?:^|\/)(?:routes|pages)(?:\/|$)/.test(target) ? 'page' : 'component';
}

export function uiScreenshotBuildId(input: {
	planCommit?: unknown;
	planSha256: string;
	codeSha256: string;
}) {
	const pin =
		typeof input.planCommit === 'string' && input.planCommit
			? input.planCommit.slice(0, 12)
			: 'nopin';
	return `ui-build:${pin}:${input.planSha256.slice(0, 12)}:${input.codeSha256.slice(0, 12)}`;
}

export function uiScreenshotProjectId(root: string, supplied?: unknown) {
	if (typeof supplied === 'string' && supplied.trim()) return supplied;
	try {
		const parsed: unknown = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
		if (isRecord(parsed) && typeof parsed['name'] === 'string' && parsed['name'].trim())
			return parsed['name'];
	} catch {
		// Fall through to the directory name; tester and verifier share the root.
	}
	return basename(root);
}

function rawPlanStates(plan: unknown): unknown[] | undefined {
	if (!isRecord(plan)) return undefined;
	if (isRecord(plan['uiWiring']) && Array.isArray(plan['uiWiring']['states']))
		return plan['uiWiring']['states'];
	return Array.isArray(plan['states']) ? plan['states'] : undefined;
}

/** Extract required applicable state names from a UI plan (excluding notApplicable). */
export function uiScreenshotPlanStates(plan: unknown): string[] | undefined {
	const raw = rawPlanStates(plan);
	if (!raw) return undefined;
	const states = new Set<string>();
	for (const entry of raw) {
		if (typeof entry === 'string' && entry.trim()) states.add(entry.trim());
		else if (isRecord(entry) && typeof entry['name'] === 'string' && entry['name'].trim()) {
			const excluded = typeof entry['notApplicable'] === 'string' && entry['notApplicable'].trim();
			const shows = typeof entry['shows'] === 'string' && entry['shows'].trim();
			if (!excluded && shows) states.add(entry['name'].trim());
		}
	}
	return [...states].sort();
}

function normalizeShot(
	sidecar: Record<string, unknown>,
	shot: Record<string, unknown>
): UiScreenshotRecord {
	const target = textOf(shot['target']) || textOf(sidecar['target']);
	const width = Number(shot['width']);
	const height = Number(shot['height']);
	return {
		targetKind:
			shot['targetKind'] === 'page' || shot['targetKind'] === 'component'
				? shot['targetKind']
				: uiScreenshotTargetKind(target),
		targetId: textOf(shot['targetId']) || textOf(sidecar['part']),
		target,
		state: textOf(shot['state']) || 'default',
		viewport: textOf(shot['viewport']) || uiScreenshotViewportForSize(width, height) || '',
		width,
		height,
		path: textOf(shot['path']),
		sha256: textOf(shot['sha256']),
		bytes: Number(shot['bytes'] ?? 0),
		capturedAt: textOf(shot['capturedAt']),
		capturedHost: textOf(shot['capturedHost']),
		buildId: textOf(shot['buildId']),
		projectId: textOf(shot['projectId']),
		codeSha256: textOf(shot['codeSha256']) || textOf(sidecar['codeSha256']),
		planSha256: textOf(shot['planSha256']) || textOf(sidecar['planSha256'])
	};
}

function readSidecar(dir: string, file: string): UiScreenshotRecord[] {
	const path = join(dir, file);
	const stats = lstatSync(path, { throwIfNoEntry: false });
	if (!stats?.isFile() || stats.isSymbolicLink())
		fail('mismatched screenshot proof: unsafe capture sidecar ' + file);
	let sidecar: unknown;
	try {
		sidecar = JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		fail('mismatched screenshot proof: unreadable sidecar ' + file);
	}
	if (!isRecord(sidecar) || !Array.isArray(sidecar['screenshots']))
		fail('mismatched screenshot proof: malformed sidecar ' + file);
	return (sidecar['screenshots'] as unknown[]).map((shot) => {
		if (!isRecord(shot)) fail('mismatched screenshot proof: malformed sidecar ' + file);
		return normalizeShot(sidecar, shot);
	});
}

/** Read every capture sidecar under outDir/part-*. Symlinked evidence refuses. */
export function collectUiScreenshotProofs(outDir: string): UiScreenshotRecord[] {
	let entries: string[] = [];
	try {
		entries = readdirSync(outDir);
	} catch {
		return [];
	}
	const records: UiScreenshotRecord[] = [];
	for (const entry of entries.sort()) {
		if (!/^part-[A-Za-z0-9]+$/.test(entry)) continue;
		const dir = join(outDir, entry);
		const stats = lstatSync(dir, { throwIfNoEntry: false });
		if (!stats?.isDirectory() || stats.isSymbolicLink())
			fail('mismatched screenshot proof: unsafe capture directory ' + entry);
		for (const file of readdirSync(dir).sort())
			if (file.endsWith('.json')) records.push(...readSidecar(dir, file));
	}
	return records;
}
