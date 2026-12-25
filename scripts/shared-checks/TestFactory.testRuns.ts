import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import { carryScores, recordScores, toScore } from './checkUnitScores';
import type { branchState } from './checkUnitHistory';
import type { Receipt, UnitJob, UnitSelection } from './checkUnitProtocol.types';

const SAFE_PART = /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/;

/** @pure A failure message without paths, machine or account names, addresses or secrets. */
export function scrubFailure(text: string, root: string, names: readonly string[] = []): string {
	let out = text.replaceAll(root, '.');
	out = out.replace(/(?:~|\/(?:Users|home|private|tmp|var|opt)\/)[^\s'"():]*/g, '[path]');
	for (const name of names) if (name.length > 2) out = out.replaceAll(name, '[name]');
	return out
		.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
		.replace(/\b(bearer)\s+\S+/gi, '$1 [redacted]')
		.replace(
			/\b([\w-]*(?:token|secret|password|api_?key)[\w-]*["']?\s*[=:]\s*)\S+/gi,
			'$1[redacted]'
		)
		.replace(/\b(?=[\w+/=-]*\d)[\w+/=-]{32,}/g, '[redacted]')
		.slice(0, 500);
}

function testRow(job: UnitJob, row: Receipt, root: string) {
	const names = [hostname(), hostname().split('.')[0]!, homedir().split('/').at(-1)!];
	return {
		id: job.id,
		name: job.shot ? job.shot.state + ' · ' + job.shot.viewport : (job.factory ?? job.module!),
		kind: job.shot ? ('screenshot' as const) : ('unit' as const),
		result: row.error ? ('fail' as const) : (row.gap?.kind ?? ('ok' as const)),
		...(row.gap ? { gapReason: row.gap.reason } : {}),
		// A result measured earlier on this tree carries no time of its own.
		durationMs: row.elapsedMs > 0 ? Math.round(row.elapsedMs) : null,
		failure: row.error ? scrubFailure(row.error, root, names) : null,
		...(row.match === undefined ? {} : { matchPercent: row.match }),
		...(row.designTarget === undefined ? {} : { referencePercent: row.designTarget })
	};
}

/** @pure The rows of one run, grouped by the part they test. Plain test files name no part. */
export function testRunRows(jobs: UnitJob[], rows: Receipt[], root: string) {
	const byId = new Map(jobs.map((job) => [job.id, job]));
	const parts = new Map<string, ReturnType<typeof testRow>[]>();
	for (const row of rows) {
		const job = byId.get(row.id);
		const part = job?.shot?.part ?? job?.factory ?? job?.module;
		if (!job || !part || !SAFE_PART.test(part)) continue;
		parts.set(part, [...(parts.get(part) ?? []), testRow(job, row, root)]);
	}
	return parts;
}

function earlierRows(path: string, commitSha: string): { id: string }[] {
	try {
		const record = JSON.parse(readFileSync(path, 'utf8'));
		return record.commitSha === commitSha && Array.isArray(record.rows) ? record.rows : [];
	} catch {
		return [];
	}
}

/** Writes `.cache/harness/test-runs/<part>.json`; runs on the same commit add to each other. */
export function writeTestRuns(root: string, commitSha: string, jobs: UnitJob[], rows: Receipt[]) {
	const directory = join(root, '.cache', 'harness', 'test-runs');
	const ranOn = process.env.GITHUB_ACTIONS === 'true' ? 'github' : process.platform;
	for (const [part, next] of testRunRows(jobs, rows, root)) {
		mkdirSync(directory, { recursive: true });
		const path = join(directory, part + '.json');
		const ids = new Set(next.map((row) => row.id));
		const kept = earlierRows(path, commitSha).filter((row) => !ids.has(row.id));
		const record = { commitSha, ranOn, rows: [...kept, ...next] };
		const temporary = path + '.' + createHash('sha256').update(String(process.pid)).digest('hex');
		writeFileSync(temporary, JSON.stringify(record, null, '\t') + '\n');
		renameSync(temporary, path);
	}
}

/** Records one clean run: its scores, its per-part rows and the scores it carries forward. */
export function recordRun(
	root: string,
	state: ReturnType<typeof branchState>,
	run: { tree: string; base?: string; jobs: UnitJob[]; rows: Receipt[]; options: UnitSelection }
) {
	const { tree, base, jobs, rows, options } = run;
	recordScores(state.home, tree, rows.map(toScore));
	writeTestRuns(root, state.head, jobs, rows);
	// A filtered run says nothing about the units it left out.
	if (!base || options.units || options.pages || options.only || options.changed) return;
	const baseTree = checkGit(root, ['rev-parse', base + '^{tree}']);
	carryScores(state.home, { base: baseTree, head: tree }, new Set(jobs.map((job) => job.id)));
}
