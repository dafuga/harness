import { poolSlots } from './checkUnitCapacity';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { checkGit } from './checkGit';
import { gateCheckVerdict } from './checkReleaseJoin';
import { buildHub, poolTemporaryDirectory } from './checkUnitBuild';
import { servePool } from './checkUnitBroker';
import { poolCall, runJobs } from './checkUnitClient';
import { branchState, allPassed, recordBranch, resultKeys } from './checkUnitHistory';
import { unitJobs } from './checkUnitJobs';
import type { UnitJob } from './checkUnitProtocol.types';

export async function runUnits(args: string[], root = process.cwd()) {
	const { values } = parseArgs({
		args,
		options: {
			serve: { type: 'boolean' },
			contexts: { type: 'string' },
			screenshots: { type: 'boolean' },
			bridge: { type: 'boolean' },
			share: { type: 'string' },
			status: { type: 'boolean' },
			list: { type: 'boolean' },
			full: { type: 'boolean' },
			trial: { type: 'boolean' },
			only: { type: 'string' },
			changed: { type: 'string', multiple: true }
		}
	});
	const state = branchState(root);
	if (values.bridge) return (await import('./checkUnitPeer')).bridge(root, state.head);
	if (values.status) {
		const pool = await poolCall(root, state.head, 'status').catch(() => null);
		console.log(
			JSON.stringify({
				branch: state.branch,
				head: state.head,
				last: state.last,
				untested: state.changed ?? 'all',
				pool: pool ? JSON.parse(pool) : null
			})
		);
		return 0;
	}
	if (values.serve) return startPool(root, !!values.trial, poolSlots(values.contexts));
	if (values.screenshots && !values.trial) throw Error('Screenshot timing requires --trial');
	if (values.screenshots) return benchmarkScreenshots(root, state.head, poolSlots(values.contexts));
	return selected(root, values, state);
}
async function startPool(root: string, trial: boolean, slots: number) {
	if (!trial && checkGit(root, ['status', '--porcelain']))
		throw Error('The approval pool requires a clean build');
	const original = process.env.TMPDIR;
	const fallback = process.platform === 'linux' ? poolTemporaryDirectory(root) : undefined;
	if (fallback) process.env.TMPDIR = fallback;
	try {
		await buildHub(root);
		return await servePool(root, slots, trial);
	} finally {
		if (fallback && original === undefined) delete process.env.TMPDIR;
		else if (fallback) process.env.TMPDIR = original;
	}
}
async function selected(
	root: string,
	values: {
		changed?: string[];
		only?: string;
		full?: boolean;
		list?: boolean;
		trial?: boolean;
		share?: string;
	},
	state: ReturnType<typeof branchState>
) {
	const changed = values.changed ?? (values.full || values.only ? undefined : state.changed);
	const jobs =
		changed?.length === 0
			? []
			: unitJobs(root, changed).filter(
					(j) => !values.only || j.id === values.only || j.shot?.part === values.only
				);
	if (values.list) {
		console.log(JSON.stringify(jobs.map((j) => j.id)));
		return 0;
	}
	if (!jobs.length) {
		if (changed?.length !== 0) throw Error('No matching unit');
		console.log('No changes since ' + state.last);
		return 0;
	}
	const partial = !!(values.only || values.changed);
	return execute(root, jobs, partial, !!values.trial, !!values.full, values.share === 'all');
}

async function execute(
	root: string,
	jobs: UnitJob[],
	partial: boolean,
	trial: boolean,
	full: boolean,
	share: boolean
) {
	const started = performance.now();
	const state = branchState(root);
	const clean = () =>
		!checkGit(root, ['status', '--porcelain']) &&
		checkGit(root, ['rev-parse', 'HEAD']) === state.head;
	if (!trial && !clean()) throw Error('Commit the test inputs before running a pinned suite');
	const pool = JSON.parse(await poolCall(root, state.head, 'status'));
	if (pool.trial !== trial) throw Error('Trial and approval comparisons require separate pools');
	const keys = trial ? jobs.map((j) => j.id) : resultKeys(root, jobs);
	const cache = join(state.home, 'passed');
	const files = new Map(jobs.map((job, i) => [job.id, join(cache, keys[i]!)]));
	const pending = jobs.filter((job) => trial || full || !existsSync(files.get(job.id)!));
	const rows = await runJobs(root, state.head, pending, share);
	const passed =
		allPassed(pending, rows) &&
		(!rows.length ||
			(await gateCheckVerdict(
				rows.map((row) => ({ id: row.id, verdict: row.error ? 'failed' : undefined }))
			)) === 'passed');
	if (!trial && clean()) {
		mkdirSync(cache, { recursive: true });
		for (const row of rows)
			if (!row.error && files.has(row.id)) writeFileSync(files.get(row.id)!, state.head);
		writeFileSync(
			join(state.home, 'latest.json'),
			JSON.stringify({ passed, at: new Date().toISOString(), ms: performance.now() - started })
		);
		if (passed && !partial) recordBranch(state);
	}
	console.log(
		JSON.stringify({
			branch: state.branch,
			head: state.head,
			trial,
			...outcome(trial, passed),
			elapsedMs: performance.now() - started,
			cached: jobs.length - pending.length,
			rows
		})
	);
	return passed ? 0 : 1;
}

async function benchmarkScreenshots(root: string, head: string, contexts: number) {
	const pool = JSON.parse(await poolCall(root, head, 'status'));
	if (!pool.trial || pool.pin !== head || pool.ready < contexts || pool.busy)
		throw Error('Start an idle trial pool with sufficient contexts on this commit');
	const jobs = unitJobs(root).filter((job) => job.shot);
	const start = performance.now();
	const rows = await runJobs(root, head, jobs, false, contexts);
	const elapsedMs = performance.now() - start;
	const captured = allPassed(jobs, rows);
	const failures = rows.filter((row) => row.error);
	console.log(
		JSON.stringify({
			head,
			contexts,
			elapsedMs,
			trial: true,
			captured,
			total: rows.length,
			failed: failures.length,
			firstError: failures[0],
			slowest: rows.sort((a, b) => b.elapsedMs - a.elapsedMs).slice(0, 3)
		})
	);
	return captured ? 0 : 1;
}

function outcome(trial: boolean, passed: boolean) {
	return trial ? { completed: passed } : { passed };
}
