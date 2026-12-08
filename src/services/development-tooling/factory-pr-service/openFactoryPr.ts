// @harness-uid u_7kti2rkrlq
import { execFile, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryPrCall,
	FactoryPrInput,
	FactoryPrResult,
	FactoryPrRunner
} from './openFactoryPr.types';

const execFileAsync = promisify(execFile);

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

/** Records calls and answers `gh pr create` with `url`; `fail` makes that command throw. */
export function createFakePrRunner(
	url: string,
	options: { fail?: 'git' | 'gh' } = {}
): FactoryPrRunner {
	const calls: FactoryPrCall[] = [];
	return {
		kind: 'fake',
		calls,
		async run(_root, call) {
			calls.push(call);
			if (options.fail === call.command) throw new Error(`fake ${call.command} failure`);
			return call.command === 'gh' ? url : '';
		}
	};
}

/**
 * Commit only `files` onto `branch` (from HEAD) through a private index, so the checkout,
 * its index and any other changes stay untouched.
 */
function commitFilesToBranch(input: FactoryPrInput): string {
	const { root } = input;
	const indexPath = resolve(
		root,
		git(root, ['rev-parse', '--git-path', 'harness-factory-pr.index'])
	);
	const env = { ...process.env, GIT_INDEX_FILE: indexPath };
	try {
		git(root, ['read-tree', 'HEAD'], env);
		git(root, ['update-index', '--add', '--', ...input.files], env);
		const tree = git(root, ['write-tree'], env);
		const commit = git(root, ['commit-tree', tree, '-p', 'HEAD', '-m', input.title], env);
		git(root, ['update-ref', `refs/heads/${input.branch}`, commit]);
		return commit;
	} finally {
		rmSync(indexPath, { force: true });
	}
}

async function runStep(input: FactoryPrInput, call: FactoryPrCall, error: string) {
	try {
		return await input.runner.run(input.root, call);
	} catch (cause) {
		const detail = cause instanceof Error ? cause.message : String(cause);
		throw new ExpectedCliError(`${error}: ${call.command} ${call.args[0]} failed: ${detail}`);
	}
}

/**
 * Open a pull request holding only `files` on `branch`: commit, push, then `gh pr create`.
 * With `mock` it returns the PR it would open and runs nothing. Refuses push-failed, PR-failed.
 */
export async function openFactoryPr(input: FactoryPrInput): Promise<FactoryPrResult> {
	const { branch, title, body, files } = input;
	const planned: FactoryPrResult = { opened: false, branch, title, body, files: [...files] };
	if (input.mock) return planned;
	const commit = commitFilesToBranch(input);
	const remote = input.remote ?? 'origin';
	await runStep(input, { command: 'git', args: ['push', remote, branch] }, 'push-failed');
	const args = ['pr', 'create', '--head', branch, '--base', input.base ?? 'main'];
	const url = await runStep(
		input,
		{ command: 'gh', args: [...args, '--title', title, '--body', body] },
		'PR-failed'
	);
	return { ...planned, opened: true, commit, url };
}
