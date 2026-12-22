import { syncPhase } from '../../src/utils/development-tooling/buildTiming';
import { pageJobs } from '../../src/utils/development-tooling/appBuildWorker';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import { gateRows } from './checkUnitGateRun';
import { recordRun } from './TestFactory.testRuns';
import { allPassed, branchState, recordSelection, resultKeys } from './checkUnitHistory';
import { unitJobs } from './TestFactory/checkUnitReads';
import { startSweep, type SweepOptions } from './TestFactory/checkUnitSweep';
import { changedFiles, chosenJobs, isPartial, lightOnly } from './TestFactory/checkUnitSelection';
import type { UnitRunOptions, UnitSelection } from './checkUnitProtocol.types';
import { finishRows, knownRows, reusedRows, runPending } from './TestFactory/checkUnitPending';
import { prototypeReport, readGaps, withGaps } from './TestFactory/prototypeStates';
export { runLanes } from './TestFactory/checkUnitPending';

export function pinError(root: string, head: string) {
	if (checkGit(root, ['status', '--porcelain']) || checkGit(root, ['rev-parse', 'HEAD']) !== head)
		return 'Unit tests require a clean checkout pinned to ' + head;
}

export function selectUnits(root: string, options: UnitSelection) {
	const state = branchState(root);
	if (options.commit !== undefined && options.commit !== state.head)
		throw Error('Unit commit mismatch');
	const partial = isPartial(options);
	const base =
		options.full || options.pages || options.design || options.only || options.changed
			? undefined
			: (options.base ?? state.last);
	const changed = changedFiles(root, options, state, base);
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
	return { state, jobs: lightOnly(jobs, options), base: changed ? base : undefined, partial };
}

export async function runSelection(root: string, options: SweepOptions) {
	const started = performance.now();
	const { state, jobs, partial, base } = syncPhase('selection', () => selectUnits(root, options));
	const { branch, head, home } = state;
	const trial = !!options.trial;
	const selectionMs = performance.now() - started;
	const initialError = !trial && pinError(root, head);
	if (initialError) throw Error(initialError);
	const tree = checkGit(root, ['rev-parse', head + '^{tree}']);
	const cacheable = trial ? [] : jobs.filter((job) => !job.shot);
	const keys = cacheable.length ? resultKeys(root, cacheable) : [];
	const cache = join(home, 'passed');
	const files = new Map(cacheable.map((job, i) => [job.id, join(cache, keys[i]!)]));
	const find = readGaps(root, options.against);
	const known = withGaps(knownRows(home, tree, jobs, options), jobs, find);
	const seen = new Set(known.map((row) => row.id));
	const pending = jobs.filter((job) => {
		if (trial || options.full) return true;
		return !seen.has(job.id) && (job.shot || !existsSync(files.get(job.id)!));
	});
	const run = startSweep({ root, home, tree, jobs, options });
	const resumed = run.resumed(pending);
	const done = new Set(resumed.map((row) => row.id));
	const left = pending.filter((job) => !done.has(job.id));
	const spent = { codeMs: 0, picturesMs: 0 };
	const ran = await run.run(() => runPending(root, head, left, { ...options, tree }, spent));
	const rows = finishRows(jobs, withGaps([...resumed, ...ran], jobs, find), !!options.design);
	// Preserve failed diagnostics without authorizing cache or branch advancement.
	const error = trial ? undefined : pinError(root, head);
	if (!trial && !error) recordRun(root, state, { tree, base, jobs, rows, options });
	const comparing = performance.now();
	const earlyCompareMs = await run.settled();
	const gate =
		options.against && !trial && !error
			? await gateRows(root, { home, jobs, pending, rows, known, options })
			: undefined;
	const compareMs = performance.now() - comparing;
	const passed = !error && (gate ? gate.passed : allPassed(pending, rows));
	run.finish(!error);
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
		stages: { selectionMs, ...spent, compareMs, earlyCompareMs },
		resumed: resumed.length,
		cached: jobs.length - pending.length,
		...((gate || options.design) && { gate, reused: reusedRows(jobs, pending, known) }),
		...prototypeReport(root, jobs, [...known, ...rows], find),
		rows
	};
}

/** Landing API. Only complete, non-trial selections can advance local history. */
export function runAffectedUnits(root: string, options: UnitRunOptions = {}) {
	const { commit, full, share, base, against, target } = options;
	return runSelection(root, { commit, full, share, base, against, target });
}
