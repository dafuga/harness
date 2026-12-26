/**
 * One build record per page, compared with the best landed page so far. It never blocks a
 * landing: what is worse is named with its cause, to be fixed before the next page starts.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { shortCommit } from '$reports/helpers/strings/shortCommit';
import { handEdits, measurePageBuild } from './measurePageBuild';
import type { MeasureName, PageBuildRecord, PageBuildRun, Worse } from './recordPageBuild.types';

export const recordsFolder = 'output/build-records';
/** A target under this one would make a page pass more easily. */
const target = 90;
const higherIsBetter = new Set<MeasureName>(['commandShare', 'reusedShare']);

function landedPages(root: string, except: string): PageBuildRecord[] {
	const folder = join(root, recordsFolder);
	if (!existsSync(folder)) return [];
	return readdirSync(folder)
		.filter((file) => file.endsWith('.json') && file !== except + '.json')
		.map((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as PageBuildRecord)
		.filter((record) => record.status === 'landed');
}

/** What is behind a worse number, as far as the run knows it. */
function behind(root: string, measure: MeasureName, run: PageBuildRun) {
	if (measure === 'faultsPerPart') return run.faults.join('; ');
	if (measure === 'handEditsPerPart')
		return 'commits by hand: ' + handEdits(root, run)!.map(shortCommit).join(', ');
	if (measure === 'commandShare') {
		const changed = new Set(run.changedParts);
		const rest = run.plan.filter((part) => part.action !== 'reuse' && !changed.has(part.name));
		return 'not built by the command: ' + rest.map((part) => part.name).join(', ');
	}
	return run.reason;
}

function bestPage(others: PageBuildRecord[], measure: MeasureName, up: boolean) {
	let best: { page: string; value: number } | undefined;
	for (const other of others) {
		const value = other.measures[measure]?.value;
		if (value === null || value === undefined) continue;
		if (!best || (up ? value > best.value : value < best.value)) best = { page: other.page, value };
	}
	return best;
}

function compare(root: string, record: PageBuildRecord, others: PageBuildRecord[]) {
	const worse: Worse[] = [];
	for (const [name, mine] of Object.entries(record.measures)) {
		const measure = name as MeasureName;
		if (mine.value === null) continue;
		const up = higherIsBetter.has(measure);
		const best = bestPage(others, measure, up);
		if (!best || (up ? mine.value >= best.value : mine.value <= best.value)) continue;
		const cause = `${mine.value} against ${best.value} on ${best.page}`;
		worse.push({ measure, cause: `${cause}; ${behind(root, measure, record)}` });
	}
	const eased = record.cases.filter((one) => one.target < target);
	if (eased.length)
		worse.push({ measure: 'target', cause: `${eased.length} pictures have a target under 90` });
	return worse;
}

export function recordPageBuild(run: PageBuildRun, root = process.cwd()) {
	const record: PageBuildRecord = { ...run, measures: measurePageBuild(root, run) };
	const worse = compare(root, record, landedPages(root, run.page));
	mkdirSync(join(root, recordsFolder), { recursive: true });
	const text = JSON.stringify({ ...record, worse }, null, '\t') + '\n';
	writeFileSync(join(root, recordsFolder, run.page + '.json'), text);
	return { record, worse };
}
