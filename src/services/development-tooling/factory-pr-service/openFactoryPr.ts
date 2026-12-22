// @harness-uid u_7kti2rkrlq
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { commitWorkingFiles } from '@dafuga01/factory-runtime/modules/commitFiles';
import { publishToGit } from '@dafuga01/factory-runtime/modules/publishToGit';
import { fakeGitRemote } from '@dafuga01/factory-runtime/modules/publishToGit.fake';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryPrCall,
	FactoryPrInput,
	FactoryPrResult,
	FactoryPrRunner
} from './openFactoryPr.types';

const execFileAsync = promisify(execFile);
const publish = publishToGit({ allow: ['topic'] });

function git(root: string, args: string[], env?: Record<string, string | undefined>): string {
	return execFileSync('git', args, {
		cwd: root,
		env: env ?? process.env,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
}

/** Runs git and gh for real. */
export function createShellPrRunner(): FactoryPrRunner {
	const calls: FactoryPrCall[] = [];
	return {
		kind: 'shell',
		calls,
		async run(root, call) {
			calls.push(call);
			const { stdout } = await execFileAsync(call.command, call.args, {
				cwd: root,
				timeout: 120_000
			});
			return stdout.trim();
		}
	};
}

/** Records calls and answers `gh pr create` with `url` (no open PR); `fail` makes that command throw. */
export function createFakePrRunner(
	url: string,
	options: { fail?: 'git' | 'gh' } = {}
): FactoryPrRunner {
	const calls: FactoryPrCall[] = [];
	const remote = fakeGitRemote(git);
	return {
		kind: 'fake',
		calls,
		async run(root, call) {
			calls.push(call);
			if (options.fail === call.command) throw new Error(`fake ${call.command} failure`);
			if (call.command === 'git') return remote(root, call.args);
			return call.args[1] === 'create' ? url : '';
		}
	};
}

/** Commit only `files` onto `branch`; a rebuild also parents the pushed tip, so no force. */
function commitFilesToBranch(input: FactoryPrInput, pushedTip?: string): string {
	const { root, files, title } = input;
	const run = (args: string[], index?: string) =>
		git(root, args, index ? { ...process.env, GIT_INDEX_FILE: index } : undefined);
	const parents = ['HEAD', ...(pushedTip ? [pushedTip] : [])];
	const commit = commitWorkingFiles(run, { files, message: title, parents });
	git(root, ['update-ref', `refs/heads/${input.branch}`, commit]);
	return commit;
}

async function runStep<T = string>(
	input: FactoryPrInput,
	call: FactoryPrCall,
	error: string,
	run = () => input.runner.run(input.root, call) as Promise<T>
) {
	try {
		return await run();
	} catch (cause) {
		const detail = cause instanceof Error ? cause.message : String(cause);
		// Git's push and fetch errors can carry the remote address, so they are never passed on.
		const shown = error === 'push-failed' ? '' : `: ${detail}`;
		throw new ExpectedCliError(`${error}: ${call.command} ${call.args[0]} failed${shown}`);
	}
}

/** The remote branch tip from an earlier build, fetched so it can parent the rebuild. */
async function fetchPushedTip(input: FactoryPrInput, remote: string) {
	const ref = `refs/heads/${input.branch}`;
	const listed = await runStep(
		input,
		gitCall(['ls-remote', '--heads', remote, ref]),
		'push-failed'
	);
	const tip = listed.split(/\s/)[0];
	if (!tip) return undefined;
	await runStep(input, gitCall(['fetch', '--quiet', remote, ref]), 'push-failed');
	return tip;
}

function gitCall(args: string[]): FactoryPrCall {
	return { command: 'git', args };
}

/** Edit the branch's open PR, or create one when none is open. */
async function createOrEditPr(input: FactoryPrInput) {
	const { branch, title, body } = input;
	const list = ['pr', 'list', '--head', branch, '--state', 'open', '--json', 'url'];
	const query = { command: 'gh' as const, args: [...list, '--jq', '.[0].url // ""'] };
	const open = await runStep(input, query, 'PR-failed');
	if (open) {
		const edit = ['pr', 'edit', open, '--title', title, '--body', body];
		await runStep(input, { command: 'gh', args: edit }, 'PR-failed');
		return open;
	}
	const args = ['pr', 'create', '--head', branch, '--base', input.base ?? 'main'];
	const create = { command: 'gh' as const, args: [...args, '--title', title, '--body', body] };
	return runStep(input, create, 'PR-failed');
}

/**
 * Open a pull request holding only `files` on `branch`: commit, push, then create the PR,
 * or edit the one already open for a rebuild.
 * With `mock` it returns the PR it would open and runs nothing. Refuses push-failed, PR-failed.
 */
export async function openFactoryPr(input: FactoryPrInput): Promise<FactoryPrResult> {
	const { branch, title, body, files } = input;
	const planned: FactoryPrResult = { opened: false, branch, title, body, files: [...files] };
	if (input.mock) return planned;
	const remote = input.remote ?? 'origin';
	const commit = commitFilesToBranch(input, await fetchPushedTip(input, remote));
	const push = (args: string[]) => input.runner.run(input.root, gitCall(args));
	const request = { ref: branch, remote, expectedCommit: commit };
	await runStep(input, gitCall(['push']), 'push-failed', () => publish(push, request));
	const url = await createOrEditPr(input);
	return { ...planned, opened: true, commit, url };
}
