// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../src/core/errors';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { getPriority, homedir, setPriority } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
	checkCommit,
	checkGit,
	checkRepository,
	pinCandidate,
	unpinCandidate
} from './shared-checks/checkGit';
import { CheckQueue, sharedCheckHome } from './shared-checks/checkQueue';
import { watchCheckClient } from './shared-checks/checkClientWatch';
import { reportCompleted } from './shared-checks/checkNotifications';
import { workCheckQueue } from './shared-checks/checkWorker';
import type { CheckCliDependencies, CheckRequest } from './shared-checks/sharedCheck.types';

const usage =
	'bun run check [--commit SHA] [--item ID] [--priority urgent|normal|low] [--release] [--exact] [--supersede REQUEST_ID] [--json]';

export async function runSharedChecks(
	deps: CheckCliDependencies = { home: sharedCheckHome, note: trackerNote }
): Promise<number> {
	const args = process.argv.slice(2);
	if (args[0] === '--part') return runCiPart(args);
	const values = checkArguments(args);
	if (values['ci-base'] && process.env.GITHUB_ACTIONS !== 'true')
		throw new ExpectedCliError('Only GitHub Actions can submit a hosted check base.');
	if (values.help) {
		console.log(
			`${usage}\nCancel on the submission host with bun run check --cancel REQUEST_ID.\nRun the foreground host worker with bun run check --serve.\n` +
				'For a second worker, install an exact-worker transport executable in the queue directory. ' +
				'It forwards BASE COMMIT TREE PLAN_ID to scripts/shared-checks/checkExactWorker.ts in the peer checkout.'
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
		return await serveChecks(queue, values, deps, abort);
	} catch (error) {
		if (abort.signal.aborted) return 130;
		throw error;
	} finally {
		process.off('SIGTERM', stop);
		process.off('SIGINT', stop);
		queue.close();
	}
}

async function serveChecks(
	queue: CheckQueue,
	values: ReturnType<typeof checkArguments>,
	deps: CheckCliDependencies,
	abort: AbortController
): Promise<number> {
	const request = values.serve ? undefined : submit(queue, values);
	const stopWatching = request && watchCheckClient(request.item, () => abort.abort());
	try {
		const { executeCandidate } = await import('./shared-checks/checkExecution');
		if (getPriority() < 10) setPriority(10);
		while (!abort.signal.aborted) {
			await workCheckQueue(queue, {
				run: (candidate, release, signal) => executeCandidate(queue, candidate, release, signal),
				note: deps.note,
				signal: abort.signal
			});
			const result = request && queue.result(request.id);
			if (result) {
				if (values.json)
					console.log(JSON.stringify({ schemaVersion: 1, ...result, commit: request!.commit }));
				else console.log(JSON.stringify(result, null, 2));
				return result.status === 'passed' ? 0 : 1;
			}
			await Bun.sleep(500);
		}
		return 130;
	} finally {
		stopWatching?.();
	}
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

function submit(queue: CheckQueue, values: ReturnType<typeof checkArguments>): CheckRequest {
	const request = buildCheckRequest(values);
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
		priority: checkPriority(values.priority ?? (values.release ? 'urgent' : 'normal')),
		release: values.release ?? false,
		exact: values.exact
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

async function trackerNote(item: string, text: string): Promise<void> {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	const child = Bun.spawn([existsSync(local) ? local : 'tracker', 'note', item, text], {
		stdin: 'ignore',
		stdout: 'ignore',
		stderr: 'ignore'
	});
	const timeout = setTimeout(() => child.kill(), 10_000);
	try {
		if ((await child.exited) !== 0) throw new ExpectedCliError('Tracker note failed.');
	} finally {
		clearTimeout(timeout);
	}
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
