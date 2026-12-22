import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { testRunRowsSchema } from '$reports/lib/projects-sessions/hub-home/TestFactory.breakdown';

const MAX_RECORD_BYTES = 256_000;
const MAX_RECORDS = 2_000;
const RECORD_NAME = /^([A-Za-z][A-Za-z0-9_.-]{0,127})\.json$/;

/** Reads the run records under `.cache/harness/test-runs`, one per part; bad files are skipped. */
export function readTestRuns(root?: string): Map<string, unknown> {
	const out = new Map<string, unknown>();
	if (!root) return out;
	const directory = join(root, '.cache', 'harness', 'test-runs');
	let names: string[];
	try {
		names = readdirSync(directory).slice(0, MAX_RECORDS);
	} catch {
		return out;
	}
	for (const name of names) {
		const part = RECORD_NAME.exec(name)?.[1];
		if (!part) continue;
		try {
			const path = join(directory, name);
			const stat = lstatSync(path);
			if (!stat.isFile() || stat.size > MAX_RECORD_BYTES) continue;
			const parsed = testRunRowsSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
			if (parsed.success) out.set(part, parsed.data);
		} catch {
			continue;
		}
	}
	return out;
}

/** Each part with its run record, when one was recorded at this checkout root. */
export function withTestRuns<T extends { id: string }>(
	parts: readonly T[],
	root?: string
): (T & { testRun?: unknown })[] {
	const runs = readTestRuns(root);
	return parts.map((part) => (runs.has(part.id) ? { ...part, testRun: runs.get(part.id) } : part));
}
