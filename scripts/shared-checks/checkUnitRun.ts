import { phase, syncPhase } from '../../src/utils/development-tooling/buildTiming';
import { pageJobs } from '../../src/utils/development-tooling/appBuildWorker';
import { scheduleNative } from './checkUnitCapacity';
import { unitThread, runVitestFiles, nativeWorkerLimit } from './checkUnitThread';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit } from './checkGit';
import { socketPath } from './checkUnitBroker';
import { poolCall, runJobs } from './checkUnitClient';
import { allPassed, branchState, recordSelection, resultKeys } from './checkUnitHistory';
import { unitJobs } from './checkUnitJobs';
import type { UnitRunOptions, UnitSelection, UnitJob } from './checkUnitProtocol.types';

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

export function selectUnits(root: string, options: UnitSelection) {
	const state = branchState(root);
	if (options.commit !== undefined && options.commit !== state.head)
		throw Error('Unit commit mismatch');
	const partial =
		!!options.pages ||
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
	const jobs = options.pages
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

async function poolStatus(root: string, head: string) {
	const body = await poolCall(root, head, 'status').catch(() => undefined);
	return body && JSON.parse(body);
}

async function withPool(
	root: string,
	head: string,
	pending: UnitJob[],
	options: UnitSelection,
	contexts: number
) {
	if (!pending.length) return [];
	const usable = (pool: Awaited<ReturnType<typeof poolStatus>>) =>
		pool?.pin === head && pool.trial === !!options.trial;
	const run = () =>
		phase('capture', () => runJobs(root, head, pending, options.share === 'all', contexts));
	if (usable(await phase('pool', () => poolStatus(root, head)))) return run();
	if (!pending.some((job) => job.shot) && options.share !== 'all') {
		const worker = unitThread(root);
		try {
			return await worker.run(pending.map((job) => job.id));
		} finally {
			worker.close();
		}
	}
	if (existsSync(socketPath(root)))
		throw Error('Local pool has a different revision or trial mode');
	const args = ['bun', 'src/cli/index.ts', 'test', 'units', '--serve'];
	if (options.trial) args.push('--trial');
	const child = Bun.spawn(args, { cwd: root, stdout: 'ignore', stderr: 'inherit' });
	try {
		await phase('pool', async () => {
			const deadline = Date.now() + 240000;
			while (Date.now() < deadline && child.exitCode === null) {
				await delay(150);
				const pool = await poolStatus(root, head);
				if (usable(pool) && pool.ready && pool.unitReady) return;
			}
			throw Error('Unit pool did not become ready for ' + head);
		});
		return await run();
	} finally {
		child.kill('SIGTERM');
		await child.exited;
	}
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

export async function runSelection(root: string, options: UnitSelection) {
	const started = performance.now();
	const { state, jobs, partial, base } = syncPhase('selection', () => selectUnits(root, options));
	const { branch, head, home } = state;
	const trial = !!options.trial;
	const initialError = !trial && pinError(root, head);
	if (initialError) throw Error(initialError);
	const tree = checkGit(root, ['rev-parse', head + '^{tree}']);
	// Screenshots always run and never use the file-result cache.
	const cacheable = trial ? [] : jobs.filter((job) => !job.shot);
	const keys = cacheable.length ? resultKeys(root, cacheable) : [];
	const cache = join(home, 'passed');
	const files = new Map(cacheable.map((job, i) => [job.id, join(cache, keys[i]!)]));
	const pending = jobs.filter(
		(job) => job.shot || trial || options.full || !existsSync(files.get(job.id)!)
	);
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
	const rows =
		filesToRun.length && pooled.length
			? await runLanes(await nativeWorkerLimit(pending.length + 1), runNative, runPool)
			: [...(await runNative()), ...(await runPool())];
	if (options.design)
		for (const row of rows) {
			if (row.designPassed === false) row.error = row.designError ?? 'Prototype target not reached';
		}
	const order = new Map(jobs.map((job, i) => [job.id, i]));
	rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
	// Preserve failed diagnostics without authorizing cache or branch advancement.
	const error = trial ? undefined : pinError(root, head);
	const passed = !error && allPassed(pending, rows);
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
		rows
	};
}

/** Landing API. Only complete, non-trial selections can advance local history. */
export function runAffectedUnits(root: string, { commit, full, share, base }: UnitRunOptions = {}) {
	return runSelection(root, { commit, full, share, base });
}
