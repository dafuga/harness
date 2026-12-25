import { baseScores } from './checkUnitBaseline';
import { regressionGate } from './checkUnitGate';
import { withPool } from './checkUnitPoolRun';
import type { Receipt, UnitJob, UnitSelection } from './checkUnitProtocol.types';
import { recordScores, toScore } from './checkUnitScores';
import { runVitestFiles } from './checkUnitThread';
import { checkGit } from './checkGit';
import { readGaps, withGaps } from './TestFactory/prototypeStates';

async function runLocally(root: string, pin: string, jobs: UnitJob[]): Promise<Receipt[]> {
	const files = jobs.filter((job) => job.testFile);
	const pooled = jobs.filter((job) => !job.testFile);
	const shots = await withPool(root, pin, pooled, { dev: true, ephemeral: true }, Infinity);
	return [...shots, ...(files.length ? await runVitestFiles(root, files) : [])];
}

/** Replace rows in place so the receipt shows the result the gate judged. */
function replaceRows(rows: Receipt[], next: Receipt[]) {
	const byId = new Map(next.map((row) => [row.id, row]));
	for (const [i, row] of rows.entries()) rows[i] = byId.get(row.id) ?? row;
}

export async function gateRows(
	root: string,
	run: {
		home: string;
		jobs: UnitJob[];
		/** Units that ran now. The rest already passed or were measured on this tree. */
		pending: UnitJob[];
		rows: Receipt[];
		known: Receipt[];
		options: UnitSelection;
	}
) {
	const { home, jobs, pending, rows, known, options } = run;
	const base = options.against!;
	if (!/^[a-f0-9]{40}$/.test(base)) throw Error('Expected a full commit to compare against');
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	const tree = checkGit(root, ['rev-parse', head + '^{tree}']);
	const targets = new Set(options.target ?? []);
	const rerun = async (ids: ReadonlySet<string>) => {
		if (!ids.size) return;
		const asked = jobs.filter((job) => ids.has(job.id));
		const shots = asked.filter((job) => !job.testFile);
		const local = await withPool(root, head, shots, { tree }, Infinity);
		const files = asked.filter((job) => job.testFile);
		const result = [...local, ...(files.length ? await runVitestFiles(root, files) : [])];
		recordScores(home, tree, result.map(toScore));
		replaceRows(rows, withGaps(result, jobs, readGaps(root, base)));
	};
	const byId = new Map(jobs.map((job) => [job.id, job]));
	// Code failures from the other computer run here before they are compared.
	await rerun(
		new Set(rows.filter((r) => r.host && r.error && !byId.get(r.id)?.shot).map((r) => r.id))
	);
	const judge = () =>
		baseScores(root, home, { base, jobs, rows: [...known, ...rows], targets }, runLocally);
	let measured = await judge();
	if (measured.unmatched.length) {
		// The other computer stopped early. Measure both commits here instead.
		await rerun(new Set(measured.unmatched));
		measured = await judge();
	}
	const ran = new Set([...pending, ...known].map((unit) => unit.id));
	const judged = jobs.filter((job) => ran.has(job.id));
	const gate = regressionGate(judged, [...known, ...rows], measured.scores, targets);
	return { ...gate, baseline: measured.scores.rows().filter((row) => ran.has(row.id)) };
}
