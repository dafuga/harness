// @harness-uid u_hnfeo3mve5
import { lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';

const SAFE_PART_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

function badRequest(message: string): never {
	throw Object.assign(new Error(`E_BAD_ACTION_REQUEST: ${message}`), {
		code: 'E_BAD_ACTION_REQUEST'
	});
}

function parseParts(raw: unknown): string[] {
	if (!Array.isArray(raw) || raw.length === 0) {
		badRequest('registry:update requires a non-empty parts list');
	}
	const parts: string[] = [];
	for (const entry of raw) {
		if (typeof entry !== 'string') badRequest('registry:update part names must be strings');
		const trimmed = entry.trim();
		if (!SAFE_PART_RE.test(trimmed) || trimmed.includes('..')) {
			badRequest(`Invalid registry part name: ${trimmed || '(empty)'}`);
		}
		if (!parts.includes(trimmed)) parts.push(trimmed);
	}
	return parts;
}

/** Validate landed UI parts and record the registry update inside the run output directory. */
export function updateUiRegistry(
	_root: string,
	request: FactoryJsonRecord,
	outDir?: string
): FactoryJsonRecord {
	const parts = parseParts(request.parts);
	if (outDir && isAbsolute(outDir)) {
		mkdirSync(outDir, { recursive: true });
		if (lstatSync(outDir).isSymbolicLink()) badRequest('Invalid run output directory');
		const recordPath = join(outDir, 'registry-update.json');
		writeFileSync(
			recordPath,
			JSON.stringify({ parts, updated: parts.length, updatedAt: new Date().toISOString() }, null, 2)
		);
	}
	return { ok: true, updated: parts.length, parts };
}
