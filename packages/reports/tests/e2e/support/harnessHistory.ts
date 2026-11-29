import type { SeededHistory, SeededRevision } from './harnessHistory.types';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixtures } from './fixtures';
import type { HarnessRevision } from '../../../src/models/explorer-ui/Harness.types';

export const home = fixtures.console;

/** What the seed script recorded about the synthetic history, read fresh for each use. */
export const seeded = (): SeededHistory =>
	JSON.parse(readFileSync(join(home, 'meta.json'), 'utf8')) as SeededHistory;

export const revision = <T = SeededRevision>(commit: string): T =>
	JSON.parse(readFileSync(join(home, 'data/revisions', `${commit}.json`), 'utf8')) as T;

/** Add a measured test model to this run's server-side revision for the duration of the case. */
export async function withMeasuredModel(
	commit: string,
	use: (detail: HarnessRevision) => Promise<void>
): Promise<void> {
	const path = join(home, 'data/revisions', `${commit}.json`);
	const original = readFileSync(path, 'utf8');
	const detail = JSON.parse(original) as HarnessRevision;
	const template = detail.registry.units.find((unit) => unit.kind === 'config')!;
	const id = 'model.acceptance-payload';
	detail.registry.units.push({
		...template,
		id,
		kind: 'model',
		title: 'Acceptance payload',
		responsibility: 'Synthetic model input for category acceptance; it describes no real source.',
		sourceMeasurements: template.sourceMeasurements?.map((item) => ({
			...item,
			unit: id,
			method: 'Synthetic model observations copied from the config fixture for category acceptance.'
		}))
	});
	writeFileSync(path, JSON.stringify(detail));
	try {
		await use(detail);
	} finally {
		writeFileSync(path, original);
	}
}

export const short = (commit: string): string => commit.slice(0, 7);

/** The twelve characters the console shows for a record or a revision in provenance facts. */
export const brief = (id: string): string => id.slice(0, 12);

/** Every ref of the inspected repository; viewing history must leave this unchanged. */
export const currentRefs = (): string =>
	execFileSync('git', ['for-each-ref', '--format=%(refname) %(objectname)'], {
		cwd: seeded().repository,
		encoding: 'utf8'
	}).trim();

export type { SeededHistory, SeededRevision } from './harnessHistory.types';
