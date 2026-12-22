import { gapList } from './TestFactory/prototypeStates';
import type { Receipt, UnitJob } from './checkUnitProtocol.types';
import { scoreHost, type TreeScores } from './checkUnitScores';
import type { GateFinding, GateResult, UnitScore } from './checkUnitScores.types';

/** Captures repeat to within 0.001 points. This allows for changes nobody can see on a page. */
export const regressionTolerance = 0.5;

type Verdict = { kind: 'passed' } | { kind: 'known' | 'blocking'; reason: string };

function targetVerdict(row: Receipt): Verdict {
	if (row.match !== undefined)
		return row.designPassed
			? { kind: 'passed' }
			: { kind: 'blocking', reason: 'Targeted part is below its design target' };
	if (!row.error) return { kind: 'passed' };
	return { kind: 'blocking', reason: row.error };
}

function visualVerdict(row: Receipt, base: UnitScore | undefined): Verdict {
	const failing = row.error || row.designPassed === false;
	if (row.match === undefined) {
		if (!failing) return { kind: 'passed' };
		const wasBroken = base ? base.match === undefined && base.error : false;
		if (wasBroken) return { kind: 'known', reason: row.error ?? 'Capture failed' };
		return { kind: 'blocking', reason: row.error ?? 'Capture failed' };
	}
	if (base?.match !== undefined) {
		if (base.designPassed && !row.designPassed)
			return { kind: 'blocking', reason: 'Passed on main and fails now' };
		if (base.match - row.match > regressionTolerance)
			return { kind: 'blocking', reason: 'Scores lower than main' };
	}
	return failing
		? { kind: 'known', reason: row.error ?? 'Below its design target' }
		: { kind: 'passed' };
}

function codeVerdict(row: Receipt, base: UnitScore | undefined): Verdict {
	if (!row.error) return { kind: 'passed' };
	return { kind: base?.error ? 'known' : 'blocking', reason: row.error };
}

function isTarget(job: UnitJob, targets: ReadonlySet<string>) {
	return !!job.shot && targets.has(job.shot.part);
}

/** Every scored screenshot can drop. Code units only matter here when they fail. */
export function needsBaseline(row: Receipt, job: UnitJob, targets: ReadonlySet<string>): boolean {
	if (isTarget(job, targets)) return false;
	return job.shot ? row.match !== undefined || !!row.error : !!row.error;
}

export function regressionGate(
	jobs: readonly UnitJob[],
	rows: readonly Receipt[],
	base: TreeScores,
	targets: ReadonlySet<string> = new Set()
): GateResult {
	const byId = new Map(jobs.map((job) => [job.id, job]));
	const blocking: GateFinding[] = [];
	const known: GateFinding[] = [];
	for (const row of rows) {
		const job = byId.get(row.id);
		if (!job) continue;
		if (row.gap && !row.error) continue;
		const before = base.get(row.id, scoreHost(row));
		const targeted = isTarget(job, targets);
		const verdict = targeted
			? targetVerdict(row)
			: job.shot
				? visualVerdict(row, before)
				: codeVerdict(row, before);
		if (verdict.kind === 'passed') continue;
		const list = verdict.kind === 'blocking' ? blocking : known;
		list.push({ id: row.id, reason: verdict.reason, match: row.match, baseMatch: before?.match });
	}
	const seen = new Set(rows.map((row) => row.id));
	for (const job of jobs)
		if (!seen.has(job.id)) blocking.push({ id: job.id, reason: 'No result was returned' });
	return {
		passed: blocking.length === 0,
		blocking,
		known,
		notInPrototype: gapList(rows, 'not-in-prototype'),
		notApplicable: gapList(rows, 'not-applicable')
	};
}
