// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../src/core/errors';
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
import { CheckQueue, sharedCheckHome } from './shared-checks/checkQueue';
import { routeSharedCheck } from './shared-checks/checkRouting';
import { runCiPart } from './shared-checks/checkScheduling';
import { trackerNote, trackerRecordReceipt } from './shared-checks/checkTrackerCli';
import { reportCompleted, workCheckQueue } from './shared-checks/checkWorker';
import type {
	CheckCliDependencies,
	CheckRequest,
	CheckResult
} from './shared-checks/sharedCheck.types';

const usage =
	'bun run check [--commit SHA] [--item ID] [--priority urgent|normal|low] [--release] [--exact] [--supersede REQUEST_ID] [--json]';

export async function runSharedChecks(
	deps: CheckCliDependencies = {
		home: sharedCheckHome,
		note: trackerNote,
		recordReceipt: trackerRecordReceipt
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
	const queue = new CheckQueue(deps.home, { concurrency: deps.concurrency });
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
		const candidate = values.serve ? undefined : buildCheckRequest(values);
		if (candidate && !values.supersede && !values['ci-base']) {
			const routed = routeSharedCheck({
				request: candidate,
				localSlotsUsed: queue.activeSlots(),
				localCapacity: queue.concurrency,
				router: deps.router
			});
			if (routed) {
				printResult(routed.result, candidate.commit, Boolean(values.json));
				return routed.result.status === 'passed' ? 0 : 1;
			}
			if (abort.signal.aborted) return 130;
		}
		const request = candidate ? enqueueRequest(queue, candidate, values.supersede) : undefined;
		if (getPriority() < 10) setPriority(10);
		return await processLocalQueue({ queue, deps, request, values, signal: abort.signal });
	} finally {
		process.off('SIGTERM', stop);
		process.off('SIGINT', stop);
		queue.close();
	}
}

async function processLocalQueue(options: {
	queue: CheckQueue;
	deps: CheckCliDependencies;
	request: CheckRequest | undefined;
	values: ReturnType<typeof checkArguments>;
	signal: AbortSignal;
}): Promise<number> {
	const { queue, deps, request, values, signal } = options;
	const { executeCandidate } = await import('./shared-checks/checkExecution');
	const runWorker = async (): Promise<number | undefined> => {
		while (!signal.aborted) {
			await workCheckQueue(queue, {
				run: (candidate, release, workerSignal) =>
					executeCandidate(queue, candidate, release, workerSignal),
				note: deps.note,
				recordReceipt: deps.recordReceipt,
				signal
			});
			const result = request && queue.result(request.id);
			if (result) {
				printResult(result, request.commit, Boolean(values.json));
				return result.status === 'passed' ? 0 : 1;
			}
			await Bun.sleep(500);
		}
		return undefined;
	};
	const count = values.serve ? queue.concurrency : 1;
	const outcomes = await Promise.all(Array.from({ length: count }, runWorker));
	return outcomes.find((code) => code !== undefined) ?? 130;
}

function printResult(result: CheckResult, commit: string, json: boolean): void {
	console.log(
		JSON.stringify(
			json ? { schemaVersion: 1, ...result, commit } : result,
			null,
			json ? undefined : 2
		)
	);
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
			cancel: { type: 'string' },
			supersede: { type: 'string' },
			'ci-base': { type: 'string' }
		}
	});
	if (
		values.cancel !== undefined &&
		Object.keys(values).some((key) => !['cancel', 'json'].includes(key))
	)
		throw new ExpectedCliError('--cancel can only be combined with --json.');
	if (values.supersede !== undefined && values.serve)
		throw new ExpectedCliError('--supersede requires a candidate submission.');
	for (const id of [values.cancel, values.supersede]) {
		if (id !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
			throw new ExpectedCliError('Expected a shared check request ID.');
	}
	return values;
}

function enqueueRequest(
	queue: CheckQueue,
	request: CheckRequest,
	superseded: string | undefined
): CheckRequest {
	pinCandidate(request);
	let id: string;
	try {
		id = queue.add(request, superseded);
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

if (import.meta.main) {
	try {
		process.exitCode = await runSharedChecks();
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'Shared check failed.');
		process.exitCode = 1;
	}
}
