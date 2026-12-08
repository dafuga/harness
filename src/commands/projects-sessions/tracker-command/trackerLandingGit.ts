// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import {
	assertSharedCheckScript,
	e2eRequiredHost,
	extractCommandStdout,
	isCheckTimeoutError,
	remoteCheckInvocation,
	repositoryName,
	runCheckWithResume,
	verifyCheckReceipt
} from './trackerLandingRemoteCheck';

import { requireSharedChecks } from './trackerLandingMessages';
import { describeCommandFailure } from './trackerLandingFailure';
const exec = promisify(execFile);
const oid = z.string().regex(/^[a-f0-9]{40}$/);
const pull = z.object({
	baseRefName: z.string().min(1),
	headRefName: z.string(),
	headRefOid: oid,
	isCrossRepository: z.literal(false),
	state: z.enum(['OPEN', 'MERGED', 'CLOSED']),
	isDraft: z.boolean(),
	closingIssuesReferences: z.array(z.unknown()),
	mergeCommit: z.object({ oid }).nullable()
});

export function trackerLandingGit(
	cwd: string,
	signal: AbortSignal,
	options?: { checkTimeoutMs?: number; maxCheckAttempts?: number }
) {
	const runner = landingRunner(cwd, signal);
	const git = (...args: string[]) => runner.command('git', args);
	return {
		async checkout() {
			const branch = await git('symbolic-ref', '--short', 'HEAD');
			if (
				['main', 'master', 'dev', 'staging', 'preprod', 'production'].includes(branch) ||
				(await git('status', '--porcelain'))
			)
				throw new ExpectedCliError('Landing needs a clean feature branch');
			const fetch = repositoryName(await git('remote', 'get-url', 'origin'));
			const push = repositoryName(await git('remote', 'get-url', '--push', '--all', 'origin'));
			if (fetch !== push)
				throw new ExpectedCliError('Fetch and push must address the same repository');
			return { branch, repo: fetch, sha: oid.parse(await git('rev-parse', 'HEAD')) };
		},
		...landingGitRefs(git),
		...landingCommands(runner, options)
	};
}

function fetchOriginBranch(git: (...args: string[]) => Promise<string>, branch: string) {
	return git('fetch', '--no-tags', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`);
}

function landingGitRefs(git: (...args: string[]) => Promise<string>) {
	return {
		async defaultBranch() {
			const output = await git('ls-remote', '--symref', 'origin', 'HEAD');
			const match = /^ref: refs\/heads\/([^\s]+)\s+HEAD$/m.exec(output);
			if (!match) throw new ExpectedCliError('Could not determine repository default branch');
			return match[1];
		},
		async base(branch = 'main') {
			const output = await git('ls-remote', '--exit-code', 'origin', `refs/heads/${branch}`);
			return oid.parse(output.split(/\s/)[0]);
		},
		async tree(sha: string) {
			return oid.parse(await git('rev-parse', sha + '^{tree}'));
		},
		async rebase(base: string, original: string, branch = 'main') {
			await fetchOriginBranch(git, branch);
			await git('cat-file', '-e', base + '^{commit}');
			await git('update-ref', 'refs/harness/landing-backups/' + original, original);
			try {
				await git('rebase', base);
			} catch (error) {
				await git('rebase', '--abort').catch(() => {});
				throw error;
			}
			await git('merge-base', '--is-ancestor', base, 'HEAD');
			return oid.parse(await git('rev-parse', 'HEAD'));
		},
		async publish(branch: string, expected: string, head: string) {
			if (head !== expected)
				await git(
					'push',
					`--force-with-lease=refs/heads/${branch}:${expected}`,
					'origin',
					`${head}:refs/heads/${branch}`
				);
		},
		async verifyMerged(sha: string, base: string, head: string, branch = 'main') {
			await fetchOriginBranch(git, branch);
			await git('merge-base', '--is-ancestor', sha, `refs/remotes/origin/${branch}`);
			const parent = await git('show', '-s', '--format=%P', sha);
			const checkedTree = await git('rev-parse', head + '^{tree}');
			if (parent !== base || (await git('rev-parse', sha + '^{tree}')) !== checkedTree)
				throw new ExpectedCliError('Squash parent or tree differs from the checked candidate');
		}
	};
}

function landingCommands(
	runner: ReturnType<typeof landingRunner>,
	options?: { checkTimeoutMs?: number; maxCheckAttempts?: number }
) {
	return {
		async pull(repo: string, number: number) {
			const fields = Object.keys(pull.shape).join(',');
			return pull.parse(
				JSON.parse(
					await runner.command('gh', [
						'pr',
						'view',
						String(number),
						'--repo',
						repo,
						'--json',
						fields
					])
				)
			);
		},
		check: (id: string, head: string, base: string) =>
			runLandingCheck(runner, { id, head, base }, options),
		merge(repo: string, pr: number, head: string) {
			return runner.command('gh', [
				'pr',
				'merge',
				String(pr),
				'--repo',
				repo,
				'--squash',
				'--match-head-commit',
				head
			]);
		}
	};
}

async function runLandingCheck(
	runner: ReturnType<typeof landingRunner>,
	target: { id: string; head: string; base: string },
	options?: { checkTimeoutMs?: number; maxCheckAttempts?: number }
) {
	const { id, head, base } = target;
	const timeout = options?.checkTimeoutMs ?? 3_600_000;
	const maxAttempts = options?.maxCheckAttempts ?? 6;
	await requireSharedChecks(runner.tryCommand, head);
	assertSharedCheckScript(await runner.command('git', ['show', head + ':package.json']));
	const expectedTree = await runner.command('git', ['rev-parse', head + '^{tree}']);
	const local = await runCheckWithResume(
		() =>
			runner.tryCommand(
				'bun',
				['run', 'check', '--item', id, '--commit', head, '--exact', '--json'],
				timeout
			),
		maxAttempts
	);
	if (local.ok) return verifyCheckReceipt(local.stdout, head, base, expectedTree);
	const remoteHost = e2eRequiredHost(local.stdout);
	if (!remoteHost) throw new ExpectedCliError(`Landing command failed: bun run${local.reason}`);
	const repoSlug = repositoryName(await runner.command('git', ['remote', 'get-url', 'origin']));
	const remote = remoteCheckInvocation(remoteHost, {
		id,
		head,
		tree: expectedTree,
		repoName: repoSlug.split('/')[1] ?? 'harness'
	});
	const remoteRes = await runCheckWithResume(
		() => runner.tryCommand(remote.bin, remote.args, timeout),
		maxAttempts
	);
	if (!remoteRes.ok)
		throw new ExpectedCliError(
			`Landing command failed: ${remote.bin} ${remote.args[0]}${remoteRes.reason}`
		);
	return verifyCheckReceipt(remoteRes.stdout, head, base, expectedTree);
}

function landingRunner(cwd: string, signal: AbortSignal) {
	const options = (timeout: number) => ({
		cwd,
		signal,
		timeout,
		maxBuffer: 8 * 1024 * 1024,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
	});
	return {
		async command(bin: string, args: string[], timeout = 60000) {
			try {
				return (await exec(bin, args, options(timeout))).stdout.trim();
			} catch (error) {
				throw new ExpectedCliError(
					`Landing command failed: ${bin} ${args[0]}${describeCommandFailure(error)}`
				);
			}
		},
		async tryCommand(bin: string, args: string[], timeout = 60000) {
			try {
				return {
					ok: true as const,
					stdout: (await exec(bin, args, options(timeout))).stdout.trim()
				};
			} catch (error) {
				return {
					ok: false as const,
					stdout: extractCommandStdout(error),
					reason: describeCommandFailure(error),
					timedOut: isCheckTimeoutError(error, signal)
				};
			}
		}
	};
}
