// @harness-uid u_tb5vh2cjta
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { TrackerBundleRecord } from './TrackerBundleService.types';

const keptReleases = 3;

export async function readRecord(file: string): Promise<TrackerBundleRecord> {
	try {
		const record = JSON.parse(await readFile(file, 'utf8')) as TrackerBundleRecord;
		if (record.version === 1 && Array.isArray(record.releases)) return record;
	} catch {
		// A missing or damaged record only means no earlier release is known.
	}
	return { version: 1, releases: [], current: null, revision: null };
}

export async function writeRecord(file: string, record: TrackerBundleRecord): Promise<void> {
	await mkdir(dirname(file), { recursive: true, mode: 0o700 });
	const staged = `${file}.${process.pid}.tmp`;
	await writeFile(staged, `${JSON.stringify(record, null, '\t')}\n`, { mode: 0o600 });
	await rename(staged, file);
}

/** Adds a release and removes only older releases this bundle itself staged. */
export async function recordRelease(
	input: { file: string; releases: string; revision: string },
	release: string,
	keep: string[]
): Promise<TrackerBundleRecord> {
	const record = await readRecord(input.file);
	const known = [...record.releases.filter((id) => id !== release), release];
	const protectedIds = new Set([release, ...keep]);
	const excess = known.length - keptReleases;
	const removable = excess > 0 ? known.filter((id) => !protectedIds.has(id)).slice(0, excess) : [];
	for (const id of removable) await rm(join(input.releases, id), { recursive: true, force: true });
	const next = {
		version: 1 as const,
		releases: known.filter((id) => !removable.includes(id)),
		current: release,
		revision: input.revision
	};
	await writeRecord(input.file, next);
	return next;
}
