// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../src/core/errors';
import { classifyCheckExecutionContext } from '../src/utils/projects-sessions/checkExecutionContext';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { getPriority, setPriority } from 'node:os';
import { parseArgs } from 'node:util';
import {
	checkCommit,
	checkRepository,
	maybeAutoRebase,
	pinCandidate,
	requireCleanCandidate,
	unpinCandidate
} from './shared-checks/checkGit';
import { drainCheckQueue, startCheckDrainer } from './shared-checks/checkDrainer';
import { CheckQueue, sharedCheckHome } from './shared-checks/checkQueue';
import { watchCheckRequest } from './shared-checks/checkProgressAlert';
import { releasePartNames } from './shared-checks/checkReleasePlan';
import { releasePeer, shareRelease } from './shared-checks/checkReleaseShare';
import { tolerateReadErrors } from './shared-checks/checkResultWait';
import { checkHousekeeping } from './shared-checks/checkHousekeeping';
import { trackerDefaultDeps } from './shared-checks/checkTrackerCli';
import { reportCompleted, workCheckQueue } from './shared-checks/checkWorker';
import type {
	CandidateTree,
	CheckCliDependencies,
	CheckRequest
} from './shared-checks/sharedCheck.types';

const usage =
	'bun run check [--commit SHA] [--item ID] [--priority urgent|normal|low] [--release [--parts NAMES | --share all]] [--exact] [--supersede REQUEST_ID] [--json]';

export async function runSharedChecks(
	deps: CheckCliDependencies = {
		home: sharedCheckHome,
		workerEntry: fileURLToPath(import.meta.url),
		...trackerDefaultDeps(sharedCheckHome, checkHousekeeping)
	},
	args = process.argv.slice(2),
	parent?: AbortSignal
): Promise<number> {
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
	parent?.throwIfAborted();
	let queue: CheckQueue;
	try {
		queue = new CheckQueue(deps.home);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		const context = classifyCheckExecutionContext(message);
		if (context)
			throw new ExpectedCliError(
				`${message} [execution context: ${context.kind}; route: ${context.route}]`
			);
		throw error;
	}
	const abort = new AbortController();
	const stop = () => abort.abort();

	parent?.addEventListener('abort', stop, { once: true });
	try {
		if (values.cancel) {
			const result = queue.cancel(checkRepository(process.cwd()), values.cancel);
			await queue.work(() => reportCompleted(queue, deps));
			console.log(JSON.stringify(result, null, values.json ? undefined : 2));
			return 0;
		}
		process.on('SIGTERM', stop);
		process.on('SIGINT', stop);
		if (values.share === shareAll) return await submitShared(queue, values, deps, abort.signal);
		if (!values.serve && !values.drain)
			return await submitAndAwait(queue, values, deps, {
				json: values.json,
				signal: abort.signal
			});
		const { executeCandidate, candidateSlots } = await import('./shared-checks/checkExecution');
		if (getPriority() < 10) setPriority(10);
		const worker = {
			...deps,
			routeCandidate: true,
			candidateSlots,
			run: (candidate: CandidateTree, release: boolean, signal: AbortSignal) =>
				executeCandidate(queue, candidate, release, signal),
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
		parent?.removeEventListener('abort', stop);
		process.off('SIGTERM', stop);
		process.off('SIGINT', stop);
		queue.close();
	}
}

const shareAll = 'all';

async function submitShared(
	queue: CheckQueue,
	values: ReturnType<typeof checkArguments>,
	deps: CheckCliDependencies,
	signal: AbortSignal
): Promise<number> {
	const local = async (share: string) =>
		await waitForResult(queue, submit(queue, { ...values, share }), deps, signal);
	const peer = releasePeer(deps.home);
	const result = await shareRelease({ peer, request: buildCheckRequest(values), signal, local });
	console.log(JSON.stringify(result, null, values.json ? undefined : 2));
	return result.status === 'passed' ? 0 : 1;
}

async function submitAndAwait(
	queue: CheckQueue,
	values: ReturnType<typeof checkArguments>,
	deps: CheckCliDependencies,
	{ json, signal }: { json?: boolean; signal: AbortSignal }
): Promise<number> {
	for (let attempt = 0; attempt < 3; attempt++) {
		const request = submit(queue, values);
		const result = await waitForResult(queue, request, deps, signal);
		if (typeof result === 'number') return result;
		// Deterministic execution-context failures are not retried in this context; only a
		// stale candidate may rebase and resubmit (maybeAutoRebase enforces that itself).
		const retryable = !result.contextKind || result.contextKind === 'stale-candidate';
		if (attempt < 2 && retryable && maybeAutoRebase(process.cwd(), values, result)) continue;
		const payload = json ? { schemaVersion: 1, ...result, commit: request.commit } : result;
		console.log(JSON.stringify(payload, null, json ? undefined : 2));
		return result.status === 'passed' ? 0 : 1;
	}
	return 1;
}

async function waitForResult(
	queue: CheckQueue,
	request: CheckRequest,
	deps: CheckCliDependencies,
	signal: AbortSignal
) {
	let probed = 0;
	const housekeeping = deps.housekeeping?.(request.item);
	const { alert } = trackerDefaultDeps(deps.home, checkHousekeeping);
	const progress = watchCheckRequest(deps.home, request, alert);
	const readResult = tolerateReadErrors();
	const startWorker = tolerateReadErrors();
	while (!signal.aborted) {
		const result = readResult(() => queue.result(request.id));
		if (result) return result;
		await progress().catch(() => {});
		if ((await housekeeping?.()) === 'orphaned') {
			console.error(
				'This shared check client lost its caller; stopping. Its request stays queued.'
			);
			return 75;
		}
		if (Date.now() - probed >= 5_000) {
			probed = Date.now();
			const worker = startWorker(() =>
				startCheckDrainer(queue, deps.workerEntry ?? process.argv[1]!)
			);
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
			parts: { type: 'string' },
			share: { type: 'string' },
			exact: { type: 'boolean' },
			priority: { type: 'string' },
			json: { type: 'boolean' },
			help: { type: 'boolean' },
			serve: { type: 'boolean' },
			drain: { type: 'boolean' },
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
	if (values.drain && Object.keys(values).length > 1)
		throw new ExpectedCliError('--drain runs the queue worker alone.');
	if (values.supersede !== undefined && values.serve)
		throw new ExpectedCliError('--supersede requires a candidate submission.');
	if (values.share !== undefined && (!values.release || !values.exact || values.parts))
		throw new ExpectedCliError('--share needs --release and --exact, and cannot use --parts.');
	const shareId = values.share === shareAll ? undefined : values.share;
	for (const id of [values.cancel, values.supersede, shareId]) {
		if (id !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
			throw new ExpectedCliError('Expected a shared check request ID.');
	}
	return values;
}

function submit(queue: CheckQueue, values: ReturnType<typeof checkArguments>): CheckRequest {
	const request = buildCheckRequest(values);
	pinCandidate(request);
	let id: string;
	try {
		id = queue.add(request, values.supersede);
	} catch (error) {
		unpinCandidate(request);
		const message = error instanceof Error ? error.message : String(error);
		const context = classifyCheckExecutionContext(message);
		if (context)
			throw new ExpectedCliError(
				`${message} [execution context: ${context.kind}; route: ${context.route}]`
			);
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
	if (!values.commit) requireCleanCandidate(process.cwd());
	return {
		id: randomUUID(),
		repo,
		commit: checkCommit(process.cwd(), values.commit ?? 'HEAD'),
		item,
		base: values['ci-base'] ? checkCommit(process.cwd(), values['ci-base']) : undefined,
		...requestPriority(values),
		release: values.release ?? false,
		...(values.parts !== undefined && {
			parts: releasePartNames(values.parts, values.release)
		}),
		...(values.share !== undefined && values.share !== shareAll && { share: values.share }),
		exact: values.exact
	};
}

function requestPriority(values: ReturnType<typeof checkArguments>) {
	const value = values.priority ?? (values.release ? 'urgent' : 'normal');
	if (value !== 'urgent' && value !== 'normal' && value !== 'low')
		throw new ExpectedCliError('Expected urgent, normal, or low check priority.');
	const priority: CheckRequest['priority'] = value;
	return { priority, ...(values.priority !== undefined ? { explicitPriority: true } : {}) };
}

function runCiPart(args: string[]): number {
	if (process.env.GITHUB_ACTIONS !== 'true' || args.length !== 2)
		throw new ExpectedCliError(
			'Check partitions run in GitHub Actions. Submit a combined release with bun run check --release.'
		);
	const cmd = ['scripts/with-resources.ts', 'agent-test', '--', 'bun', 'scripts/run-checks.ts'];
	return spawnSync('bun', [...cmd, ...args], { stdio: 'inherit' }).status ?? 1;
}

if (import.meta.main) {
	try {
		process.exitCode = await runSharedChecks();
	} catch (error) {
		const message =
			error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
				? error.message
				: 'Shared check failed.';
		console.error(message);
		process.exitCode = 1;
	}
}
