// @harness-uid u_7kti2rkrlq
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { publishToGit } from '@dafuga01/factory-runtime/modules/publishToGit';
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
	const remote = fakeRemote();
	return {
		kind: 'fake',
		calls,
		async run(root, call) {
			calls.push(call);
			if (options.fail === call.command) throw new Error(`fake ${call.command} failure`);
			if (call.command === 'git')
				return call.args[0] === 'show-ref' ? git(root, call.args) : remote(call.args);
			return call.args[1] === 'create' ? url : '';
		}
	};
}

/** Just enough of a remote for the verified push: it reads back what was pushed. */
function fakeRemote() {
	let pushed = '';
	return (args: string[]) => {
		if (args[0] === 'remote') return 'fake-remote';
		if (args[0] === 'push') {
			pushed = args.at(-1)!.replace(':', '\t');
			return ' \t' + args.at(-1);
		}
		return args[1] === '--refs' ? pushed : '';
	};
}

/**
 * Commit only `files` onto `branch` (from HEAD) through a private index, so the checkout,
 * its index and any other changes stay untouched. A rebuild also parents the pushed
 * branch tip, so the push fast-forwards the open PR without force.
 */
function commitFilesToBranch(input: FactoryPrInput, pushedTip?: string): string {
	const { root } = input;
	// One index per call: builds sharing a checkout must not mix their files.
	const scratch = mkdtempSync(join(tmpdir(), 'factory-pr-'));
	const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') };
	try {
		git(root, ['read-tree', 'HEAD'], env);
		git(root, ['update-index', '--add', '--', ...input.files], env);
		const tree = git(root, ['write-tree'], env);
		const parents = ['-p', 'HEAD', ...(pushedTip ? ['-p', pushedTip] : [])];
		const commit = git(root, ['commit-tree', tree, ...parents, '-m', input.title], env);
		git(root, ['update-ref', `refs/heads/${input.branch}`, commit]);
		return commit;
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

async function runStep(input: FactoryPrInput, call: FactoryPrCall, error: string) {
	try {
		return await input.runner.run(input.root, call);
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

/** The same verified push the factory runs use: the remote must read back this commit. */
async function pushVerified(input: FactoryPrInput, remote: string, commit: string) {
	try {
		const git = (args: string[]) => input.runner.run(input.root, gitCall(args));
		await publish(git, { ref: input.branch, remote, expectedCommit: commit });
	} catch (cause) {
		const detail = cause instanceof Error ? cause.message : String(cause);
		throw new ExpectedCliError(`push-failed: git push failed: ${detail}`);
	}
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
	await pushVerified(input, remote, commit);
	const url = await createOrEditPr(input);
	return { ...planned, opened: true, commit, url };
}
