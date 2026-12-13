// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../src/core/errors';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { getPriority, setPriority } from 'node:os';
import { parseArgs } from 'node:util';
import {
	checkCommit,
	checkGit,
	checkRepository,
	pinCandidate,
	unpinCandidate
} from './shared-checks/checkGit';
import { drainCheckQueue, startCheckDrainer } from './shared-checks/checkDrainer';
import { CheckQueue, sharedCheckHome } from './shared-checks/checkQueue';
import { checkHousekeeping } from './shared-checks/checkHousekeeping';
import { trackerAlert, trackerNote, trackerRecordReceipt } from './shared-checks/checkTrackerCli';
import { reportCompleted, workCheckQueue } from './shared-checks/checkWorker';
import type {
	CandidateTree,
	CheckCliDependencies,
	CheckRequest
} from './shared-checks/sharedCheck.types';

const usage =
	'bun run check [--commit SHA] [--item ID] [--priority urgent|normal|low] [--release] [--exact] [--supersede REQUEST_ID] [--json]';

export async function runSharedChecks(
	deps: CheckCliDependencies = {
		home: sharedCheckHome,
		note: trackerNote,
		recordReceipt: trackerRecordReceipt,
		housekeeping: (item) => checkHousekeeping({ home: sharedCheckHome, item, alert: trackerAlert })
	}
): Promise<number> {
	const args = process.argv.slice(2);
	if (args[0] === '--part') return runCiPart(args);
	const values = checkArguments(args);
	if (values['ci-base'] && process.env.GITHUB_ACTIONS !== 'true')
		throw new ExpectedCliError('Only GitHub Actions can submit a hosted check base.');
	if (values.help) {
		console.log(
			`${usage}\nCancel on the submission host with bun run check --cancel REQUEST_ID.\nRun the foreground host worker with bun run check --serve.`
		);
		return 0;
	}
	const queue = new CheckQueue(deps.home);
	const abort = new AbortController();
	const stop = () => abort.abort();
	try {
		if (values.cancel) {
			const result = queue.cancel(checkRepository(process.cwd()), values.cancel);
			await queue.work(() => reportCompleted(queue, deps));
			console.log(JSON.stringify(result, null, values.json ? undefined : 2));
			return 0;
		}
		process.on('SIGTERM', stop);
		process.on('SIGINT', stop);
		if (!values.serve && !values.drain)
			return await awaitResult(queue, submit(queue, values), deps, {
				json: values.json,
				signal: abort.signal
			});
		const { executeCandidate } = await import('./shared-checks/checkExecution');
		if (getPriority() < 10) setPriority(10);
		const worker = {
			run: (candidate: CandidateTree, release: boolean, signal: AbortSignal) =>
				executeCandidate(queue, candidate, release, signal),
			note: deps.note,
			recordReceipt: deps.recordReceipt,
			signal: abort.signal
		};
		if (values.drain) return await drainCheckQueue(queue, worker);
		const housekeeping = deps.housekeeping?.(undefined);
		while (!abort.signal.aborted) {
			await workCheckQueue(queue, worker);
			await housekeeping?.();
			await Bun.sleep(500);
		}
		return 130;
	} finally {
		process.off('SIGTERM', stop);
		process.off('SIGINT', stop);
		queue.close();
	}
}

/** Wait for the request's result; a detached worker runs the batch, so stopping this client stops only the wait. */
async function awaitResult(
	queue: CheckQueue,
	request: CheckRequest,
	deps: CheckCliDependencies,
	{ json, signal }: { json?: boolean; signal: AbortSignal }
): Promise<number> {
	let probed = 0;
	const housekeeping = deps.housekeeping?.(request.item);
	while (!signal.aborted) {
		const result = queue.result(request.id);
		if (result) {
			if (json)
				console.log(JSON.stringify({ schemaVersion: 1, ...result, commit: request.commit }));
			else console.log(JSON.stringify(result, null, 2));
			return result.status === 'passed' ? 0 : 1;
		}
		if ((await housekeeping?.()) === 'orphaned') {
			console.error(
				'This shared check client lost its caller; stopping. Its request stays queued.'
			);
			if (json && request.exact) console.error(`Orphaned exact check ${request.id}`);
			return 75;
		}
		if (Date.now() - probed >= 5_000) {
			probed = Date.now();
			const worker = startCheckDrainer(queue, process.argv[1]!);
			if (worker) console.error(worker);
		}
		await Bun.sleep(500);
	}
	return 130;
}

function checkArguments(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			commit: { type: 'string' },
			item: { type: 'string' },
			release: { type: 'boolean' },
			exact: { type: 'boolean' },
			priority: { type: 'string' },
			json: { type: 'boolean' },
			help: { type: 'boolean' },
			serve: { type: 'boolean' },
			drain: { type: 'boolean' },
			cancel: { type: 'string' },
			watch: { type: 'string' },
			supersede: { type: 'string' },
			'ci-base': { type: 'string' }
		}
	});
	if (
		values.cancel !== undefined &&
		Object.keys(values).some((key) => !['cancel', 'json'].includes(key))
	)
		throw new ExpectedCliError('--cancel can only be combined with --json.');
	if (values.drain && Object.keys(values).length > 1)
		throw new ExpectedCliError('--drain runs the queue worker alone.');
	if (values.supersede !== undefined && values.serve)
		throw new ExpectedCliError('--supersede requires a candidate submission.');
	if (
		values.watch !== undefined &&
		(!values.item ||
			!values.commit ||
			!values.exact ||
			Object.keys(values).some(
				(key) => !['watch', 'item', 'commit', 'exact', 'json'].includes(key)
			))
	)
		throw new ExpectedCliError('--watch requires an exact item and commit.');
	for (const id of [values.cancel, values.supersede, values.watch]) {
		if (id !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
			throw new ExpectedCliError('Expected a shared check request ID.');
	}
	return values;
}

function submit(queue: CheckQueue, values: ReturnType<typeof checkArguments>): CheckRequest {
	const request = buildCheckRequest(values);
	if (values.watch) {
		const pending = queue.pending().find((row) => row.id === values.watch);
		if (
			!pending?.exact ||
			pending.release ||
			pending.base !== request.base ||
			pending.repo !== request.repo ||
			pending.commit !== request.commit ||
			pending.item !== request.item
		)
			throw new ExpectedCliError('The exact shared check is no longer pending or does not match.');
		return pending;
	}
	pinCandidate(request);
	let id: string;
	try {
		id = queue.add(request, values.supersede);
	} catch (error) {
		unpinCandidate(request);
		throw error;
	}
	if (id !== request.id) unpinCandidate(request);
	console.error(
		`${id === request.id ? 'Queued' : 'Resuming'} shared check ${id} for ${request.commit}.`
	);
	return { ...request, id };
}

function buildCheckRequest(values: ReturnType<typeof checkArguments>): CheckRequest {
	const repo = checkRepository(process.cwd());
	const item = values.item ?? process.env.TRACKER_ITEM_ID;
	if (item && !/^[a-z0-9]{6,12}$/.test(item))
		throw new ExpectedCliError('Expected a Tracker item ID.');
	if (!values.commit) requireCleanCandidate();
	return {
		id: randomUUID(),
		repo,
		commit: checkCommit(process.cwd(), values.commit ?? 'HEAD'),
		item,
		base: values['ci-base'] ? checkCommit(process.cwd(), values['ci-base']) : undefined,
		...requestPriority(values),
		release: values.release ?? false,
		exact: values.exact
	};
}

function requestPriority(values: ReturnType<typeof checkArguments>) {
	return {
		priority: checkPriority(values.priority ?? (values.release ? 'urgent' : 'normal')),
		...(values.priority !== undefined ? { explicitPriority: true } : {})
	};
}

function checkPriority(value: string): CheckRequest['priority'] {
	if (value === 'urgent' || value === 'normal' || value === 'low') return value;
	throw new ExpectedCliError('Expected urgent, normal, or low check priority.');
}

function requireCleanCandidate(): void {
	if (checkGit(process.cwd(), ['status', '--porcelain', '--untracked-files=normal']))
		throw new ExpectedCliError(
			'Commit the changes before submitting, or use --commit to select a committed snapshot.'
		);
}

function runCiPart(args: string[]): number {
	if (process.env.GITHUB_ACTIONS !== 'true' || args.length !== 2)
		throw new ExpectedCliError(
			'Check partitions run in GitHub Actions. Submit a combined release with bun run check --release.'
		);
	return (
		spawnSync(
			'bun',
			['scripts/with-resources.ts', 'agent-test', '--', 'bun', 'scripts/run-checks.ts', ...args],
			{
				stdio: 'inherit'
			}
		).status ?? 1
	);
}

if (import.meta.main) {
	try {
		process.exitCode = await runSharedChecks();
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'Shared check failed.');
		process.exitCode = 1;
	}
}
