import { pageJobs } from '../../src/utils/development-tooling/appBuildWorker';
import { scheduleNative } from './checkUnitCapacity';
import { unitThread, runVitestFiles, nativeWorkerLimit } from './checkUnitThread';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit } from './checkGit';
import { socketPath } from './checkUnitBroker';
import { poolCall, runJobs } from './checkUnitClient';
import { allPassed, branchState, recordBranch, resultKeys } from './checkUnitHistory';
import { unitJobs } from './checkUnitJobs';
import type { UnitRunOptions, UnitSelection, UnitJob } from './checkUnitProtocol.types';

function assertPin(root: string, head: string) {
	if (checkGit(root, ['status', '--porcelain']) || checkGit(root, ['rev-parse', 'HEAD']) !== head)
		throw Error('Unit tests require a clean checkout pinned to ' + head);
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
	const run = () => runJobs(root, head, pending, options.share === 'all', contexts);
	if (usable(await poolStatus(root, head))) return run();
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
		const deadline = Date.now() + 240000;
		while (Date.now() < deadline && child.exitCode === null) {
			await delay(150);
			const pool = await poolStatus(root, head);
			if (usable(pool) && pool.ready && pool.unitReady) return await run();
		}
		throw Error('Unit pool did not become ready for ' + head);
	} finally {
		child.kill('SIGTERM');
		await child.exited;
	}
}

function recordSelection(
	root: string,
	state: ReturnType<typeof branchState>,
	info: {
		cache: string;
		files: Map<string, string>;
		rows: Awaited<ReturnType<typeof withPool>>;
		passed: boolean;
		partial: boolean;
		elapsedMs: number;
	}
) {
	assertPin(root, state.head);
	mkdirSync(info.cache, { recursive: true });
	for (const row of info.rows) {
		if (
			!(row.host && row.id.startsWith('vitest:')) &&
			!row.error &&
			row.buildPassed === undefined &&
			info.files.has(row.id)
		)
			writeFileSync(info.files.get(row.id)!, state.head);
	}
	writeFileSync(
		join(state.home, 'latest.json'),
		JSON.stringify({ passed: info.passed, at: new Date().toISOString(), ms: info.elapsedMs })
	);
	if (info.passed && !info.partial) recordBranch(state);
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
	const { state, jobs, partial, base } = selectUnits(root, options);
	const { branch, head, home } = state;
	const trial = !!options.trial;
	if (!trial) assertPin(root, head);
	const tree = checkGit(root, ['rev-parse', head + '^{tree}']);
	const keys = trial || !jobs.length ? [] : resultKeys(root, jobs);
	const cache = join(home, 'passed');
	const files = new Map(jobs.map((job, i) => [job.id, join(cache, keys[i] ?? job.id)]));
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
	const runPool = (contexts = options.pageSlots ?? Infinity) =>
		withPool(root, head, pooled, options, contexts);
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
	const passed = allPassed(pending, rows);
	const elapsedMs = performance.now() - started;
	if (!trial) recordSelection(root, state, { cache, files, rows, passed, partial, elapsedMs });
	return {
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
