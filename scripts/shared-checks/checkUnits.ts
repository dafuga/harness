import { poolSlots } from './checkUnitCapacity';
import { runSelection, selectUnits } from './checkUnitRun';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { checkGit } from './checkGit';
import { buildHub, buildPreview, poolTemporaryDirectory, syncSharedHub } from './checkUnitBuild';
import { servePool } from './checkUnitBroker';
import { poolCall, runJobs } from './checkUnitClient';
import { branchState, allPassed } from './checkUnitHistory';
import { unitJobs } from './checkUnitJobs';

async function printUnitStatus(root: string, state: ReturnType<typeof branchState>) {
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

function handleSpecialUnitFlag(
	root: string,
	values: {
		bridge?: boolean;
		status?: boolean;
		serve?: boolean;
		dev?: boolean;
		trial?: boolean;
		contexts?: string;
		screenshots?: boolean;
		list?: boolean;
		design?: boolean;
		commit?: string;
		base?: string;
		share?: string;
		full?: boolean;
		only?: string;
		changed?: string[];
	},
	state: ReturnType<typeof branchState>
) {
	if (values.bridge)
		return import('./checkUnitBridge').then((m) => m.openBridge(root, state.head, values.commit));
	if (values.status) return printUnitStatus(root, state);
	if (values.serve)
		// Open sockets from test workers can keep the process alive after its teardown ends.
		return startPool(root, !!values.trial, poolSlots(values.contexts), !!values.dev).then((code) =>
			process.exit(code)
		);
	if (values.screenshots && !values.trial) throw Error('Screenshot timing requires --trial');
	if (values.screenshots) return benchmarkScreenshots(root, state.head, poolSlots(values.contexts));
	if (values.list) {
		console.log(JSON.stringify(selectUnits(root, values).jobs.map((j) => j.id)));
		return Promise.resolve(0);
	}
	return undefined;
}

export async function runUnits(args: string[], root = process.cwd()) {
	const { values } = parseArgs({
		args,
		options: {
			design: { type: 'boolean' },
			commit: { type: 'string' },
			base: { type: 'string' },
			against: { type: 'string' },
			target: { type: 'string', multiple: true },
			json: { type: 'boolean' },
			serve: { type: 'boolean' },
			dev: { type: 'boolean' },
			contexts: { type: 'string' },
			screenshots: { type: 'boolean' },
			bridge: { type: 'boolean' },
			share: { type: 'string' },
			status: { type: 'boolean' },
			list: { type: 'boolean' },
			full: { type: 'boolean' },
			trial: { type: 'boolean' },
			only: { type: 'string' },
			'units-file': { type: 'string' },
			changed: { type: 'string', multiple: true }
		}
	});
	const state = branchState(root);
	const special = handleSpecialUnitFlag(root, values, state);
	if (special) return special;
	const chosen = values['units-file'];
	const units = chosen ? (JSON.parse(readFileSync(chosen, 'utf8')) as string[]) : undefined;
	const result = await runSelection(root, { ...values, units });
	console.log(JSON.stringify(result));
	return result.completed ? 0 : 1;
}
async function startPool(root: string, trial: boolean, slots: number, liveDev = false) {
	if (!trial && checkGit(root, ['status', '--porcelain']))
		throw Error('The approval pool requires a clean build');
	const original = process.env.TMPDIR;
	const fallback = process.platform === 'linux' ? poolTemporaryDirectory(root) : undefined;
	if (fallback) process.env.TMPDIR = fallback;
	try {
		if (liveDev) {
			await syncSharedHub(root);
			await buildPreview(root);
		} else {
			await buildHub(root);
		}
		return await servePool(root, slots, trial, liveDev);
	} finally {
		if (fallback && original === undefined) delete process.env.TMPDIR;
		else if (fallback) process.env.TMPDIR = original;
	}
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
