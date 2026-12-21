import { syncPhase } from '../../src/utils/development-tooling/buildTiming';
import { pageJobs } from '../../src/utils/development-tooling/appBuildWorker';
import { scheduleNative } from './checkUnitCapacity';
import { runVitestFiles, nativeWorkerLimit } from './checkUnitThread';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import { withPool } from './checkUnitPoolRun';
import { gateRows } from './checkUnitGateRun';
import { carryScores, readScores, recordScores, scoreHost, toScore } from './checkUnitScores';
import { allPassed, branchState, recordSelection, resultKeys } from './checkUnitHistory';
import { unitJobs } from './checkUnitJobs';
import type { Receipt, UnitRunOptions, UnitSelection, UnitJob } from './checkUnitProtocol.types';

export function pinError(root: string, head: string) {
	if (checkGit(root, ['status', '--porcelain']) || checkGit(root, ['rev-parse', 'HEAD']) !== head)
		return 'Unit tests require a clean checkout pinned to ' + head;
}

function resolveChangedFiles(
	root: string,
	options: UnitSelection,
	state: ReturnType<typeof branchState>,
	base: string | undefined
) {
	if (options.base === undefined) return options.changed ?? (base ? state.changed : undefined);
	if (!/^[a-f0-9]{40}$/.test(options.base)) throw Error('Expected a full base SHA');
	checkGit(root, ['merge-base', '--is-ancestor', options.base, state.head]);
	return checkGit(root, ['diff', '--no-renames', '--name-only', '-z', options.base, state.head])
		.split('\0')
		.filter(Boolean);
}

/** Units the caller already chose. An unknown name is an error, never a silent skip. */
function chosenJobs(root: string, ids: string[]) {
	const wanted = new Set(ids);
	const jobs = unitJobs(root, undefined, true).filter((job) => wanted.delete(job.id));
	if (wanted.size) throw Error('Unknown units: ' + [...wanted].slice(0, 5).join(', '));
	return jobs;
}

export function selectUnits(root: string, options: UnitSelection) {
	const state = branchState(root);
	if (options.commit !== undefined && options.commit !== state.head)
		throw Error('Unit commit mismatch');
	const partial =
		!!options.pages ||
		!!options.units ||
		options.only !== undefined ||
		!!options.changed ||
		options.base !== undefined;
	if (options.changed?.length === 0 || options.only === '') throw Error('Empty unit filter');
	if (options.share !== undefined && options.share !== 'all') throw Error('Expected --share all');
	if (options.full && partial) throw Error('Full runs cannot be filtered');
	const base =
		options.full || options.pages || options.design || options.only || options.changed
			? undefined
			: (options.base ?? state.last);
	const changed = resolveChangedFiles(root, options, state, base);
	const catalog = changed?.length === 0 ? [] : unitJobs(root, changed, !options.design);
	const layoutRoutes = new Set(
		catalog.flatMap((j) =>
			j.shot?.kind === 'page' && j.shot.part === options.only ? [j.shot.route] : []
		)
	);
	const jobs = options.units
		? chosenJobs(root, options.units)
		: options.pages
			? pageJobs(root, options.pages, catalog)
			: catalog.filter(
					(j) =>
						!options.only ||
						j.id === options.only ||
						j.shot?.part === options.only ||
						(j.shot?.part === 'AppShell' && layoutRoutes.has(j.shot.route))
				);
	if (!jobs.length && changed?.length !== 0) throw Error('No matching unit');
	return { state, jobs, base: changed ? base : undefined, partial };
}

// Give Playwright a third of the slots and reserve one for contract replay.
export async function runLanes<T>(
	slots: number,
	native: (cap: () => number) => Promise<T[]>,
	pool: (contexts: number) => Promise<T[]>
) {
	if (slots < 3) return [...(await native(() => Infinity)), ...(await pool(slots))];
	const contexts = Math.floor(slots / 3);
	let busy = true;
	const [tests, shots] = await Promise.allSettled([
		native(() => (busy ? slots - contexts - 1 : Infinity)),
		pool(contexts).finally(() => {
			busy = false;
		})
	]);
	if (tests.status === 'rejected') throw tests.reason;
	if (shots.status === 'rejected') throw shots.reason;
	return [...tests.value, ...shots.value];
}

/** Results already measured on this exact tree. A failed code unit always runs again. */
function knownRows(home: string, tree: string, jobs: UnitJob[], options: UnitSelection) {
	if (options.trial || options.full) return [];
	const scores = readScores(home, tree);
	return jobs.flatMap((job): Receipt[] => {
		const score = scores.get(job.id, scoreHost({}));
		if (!score || (score.error && score.match === undefined)) return [];
		const usable = options.against || options.design || !score.error;
		if (!usable || (options.design && score.designPassed === false)) return [];
		const { match, designPassed, error } = score;
		return [{ id: job.id, match, designPassed, error, elapsedMs: 0 }];
	});
}

async function runPending(
	root: string,
	head: string,
	pending: UnitJob[],
	options: UnitSelection & { tree?: string }
) {
	const trial = !!options.trial;
	const filesToRun = pending.filter((job) => job.testFile);
	const pooled = pending.filter((job) => !job.testFile);
	const runNative = (cap = () => Infinity) =>
		scheduleNative(
			filesToRun,
			cap,
			() => nativeWorkerLimit(filesToRun.length),
			(batch, limit) =>
				runVitestFiles(root, batch, limit, options.share === 'all' && !trial ? head : undefined)
		);
	const runPool = (contexts = Infinity) => withPool(root, head, pooled, options, contexts);
	return filesToRun.length && pooled.length
		? runLanes(await nativeWorkerLimit(pending.length + 1), runNative, runPool)
		: [...(await runNative()), ...(await runPool())];
}

function finishRows(jobs: UnitJob[], rows: Receipt[], design: boolean) {
	if (design)
		for (const row of rows)
			if (row.designPassed === false) row.error = row.designError ?? 'Prototype target not reached';
	const order = new Map(jobs.map((job, i) => [job.id, i]));
	return rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
}

export async function runSelection(root: string, options: UnitSelection) {
	const started = performance.now();
	const { state, jobs, partial, base } = syncPhase('selection', () => selectUnits(root, options));
	const { branch, head, home } = state;
	const trial = !!options.trial;
	const initialError = !trial && pinError(root, head);
	if (initialError) throw Error(initialError);
	const tree = checkGit(root, ['rev-parse', head + '^{tree}']);
	const cacheable = trial ? [] : jobs.filter((job) => !job.shot);
	const keys = cacheable.length ? resultKeys(root, cacheable) : [];
	const cache = join(home, 'passed');
	const files = new Map(cacheable.map((job, i) => [job.id, join(cache, keys[i]!)]));
	const known = knownRows(home, tree, jobs, options);
	const seen = new Set(known.map((row) => row.id));
	const pending = jobs.filter((job) => {
		if (trial || options.full) return true;
		return !seen.has(job.id) && (job.shot || !existsSync(files.get(job.id)!));
	});
	const rows = finishRows(
		jobs,
		await runPending(root, head, pending, { ...options, tree }),
		!!options.design
	);
	// Preserve failed diagnostics without authorizing cache or branch advancement.
	const error = trial ? undefined : pinError(root, head);
	if (!trial && !error) recordScoresFor(root, state, { tree, base, jobs, rows, options });
	const gate =
		options.against && !trial && !error
			? await gateRows(root, { home, jobs, pending, rows, known, options })
			: undefined;
	const passed = !error && (gate ? gate.passed : allPassed(pending, rows));
	const elapsedMs = performance.now() - started;
	if (!trial && !error) recordSelection(state, { cache, files, rows, passed, partial, elapsedMs });
	return {
		error,
		branch,
		head,
		tree,
		base,
		trial,
		passed: passed && !trial,
		completed: passed,
		total: jobs.length,
		elapsedMs,
		cached: jobs.length - pending.length,
		...(gate ? { gate, reused: reusedRows(jobs, pending, known) } : {}),
		rows
	};
}

/** Results from earlier runs on the same content, so a caller can tell reused from missing. */
function reusedRows(jobs: UnitJob[], pending: UnitJob[], known: Receipt[]): Receipt[] {
	const ran = new Set(pending.map((job) => job.id));
	const scored = new Map(known.map((row) => [row.id, row]));
	return jobs.flatMap((job) =>
		ran.has(job.id) ? [] : [scored.get(job.id) ?? { id: job.id, elapsedMs: 0 }]
	);
}

function recordScoresFor(
	root: string,
	state: ReturnType<typeof branchState>,
	run: {
		tree: string;
		base?: string;
		jobs: UnitJob[];
		rows: Receipt[];
		options: UnitSelection;
	}
) {
	const { tree, base, jobs, rows, options } = run;
	recordScores(state.home, tree, rows.map(toScore));
	// A filtered run says nothing about the units it left out.
	if (!base || options.units || options.pages || options.only || options.changed) return;
	const baseTree = checkGit(root, ['rev-parse', base + '^{tree}']);
	carryScores(state.home, { base: baseTree, head: tree }, new Set(jobs.map((job) => job.id)));
}

/** Landing API. Only complete, non-trial selections can advance local history. */
export function runAffectedUnits(root: string, options: UnitRunOptions = {}) {
	const { commit, full, share, base, against, target } = options;
	return runSelection(root, { commit, full, share, base, against, target });
}
