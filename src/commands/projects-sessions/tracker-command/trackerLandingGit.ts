// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import {
	extractCommandStdout,
	isCheckTimeoutError,
	repositoryName
} from './trackerLandingRemoteCheck';
import { runLandingCheck } from './trackerLandingCheck';
import type { LandingOptions } from './trackerLandingRemote.types';
import { isConnectionLost } from './trackerLandingRemoteRetry';
import { describeCommandFailure } from './trackerLandingFailure';
import { guardWorkflowEditsBeforePush } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerWorkflowPushGuard';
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

export function trackerLandingGit(cwd: string, signal: AbortSignal, options?: LandingOptions) {
	const runner = landingRunner(cwd, signal);
	const git = (...args: string[]) => runner.command('git', args);
	return {
		async checkout() {
			const sparse = await runner.tryCommand('git', [
				'config',
				'--bool',
				'--get',
				'core.sparseCheckout'
			]);
			if (sparse.ok && sparse.stdout === 'true')
				throw new ExpectedCliError(
					'Landing from a sparse checkout is not supported. Run `git sparse-checkout disable` or land from a full checkout.'
				);
			const branch = await git('symbolic-ref', '--short', 'HEAD');
			if (
				['main', 'master', 'dev', 'staging', 'preprod', 'production'].includes(branch) ||
				(await git('status', '--porcelain'))
			)
				throw new ExpectedCliError('Landing needs a clean feature branch');
			return {
				branch,
				repo: await landingRepository(git),
				sha: oid.parse(await git('rev-parse', 'HEAD'))
			};
		},
		...landingGitRefs(git, cwd),
		...landingCommands(runner, options)
	};
}

function fetchOriginBranch(git: (...args: string[]) => Promise<string>, branch: string) {
	return git('fetch', '--no-tags', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`);
}

function landingGitRefs(git: (...args: string[]) => Promise<string>, cwd: string) {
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
		async factoryChanges(base: string, head: string) {
			const paths = ['designs/factories/', 'output/built-factories/'];
			return Boolean(await git('diff', '--name-only', base, head, '--', ...paths));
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
			if (head === expected) return;
			const guard = await guardWorkflowEditsBeforePush({ cwd, base: expected, head });
			if (!guard.allowed) throw new ExpectedCliError(guard.reason);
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

export function trackerLandingRepository(cwd: string, signal: AbortSignal) {
	const runner = landingRunner(cwd, signal);
	return landingRepository((...args) => runner.command('git', args));
}

async function landingRepository(git: (...args: string[]) => Promise<string>) {
	const fetch = repositoryName(await git('remote', 'get-url', 'origin'));
	const push = repositoryName(await git('remote', 'get-url', '--push', '--all', 'origin'));
	if (fetch !== push) throw new ExpectedCliError('Fetch and push must address the same repository');
	return fetch;
}

function landingCommands(runner: ReturnType<typeof landingRunner>, options?: LandingOptions) {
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
		async checkFactories(base: string, head: string) {
			await runLandingCheck(runner, { id: 'factory', head, base }, options);
		},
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

function landingRunner(cwd: string, signal: AbortSignal) {
	const options = (timeout: number) => ({
		cwd,
		signal,
		timeout,
		maxBuffer: 8 * 1024 * 1024,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
	});
	return {
		signal,
		/** Runs without the aborted signal so a cancelled landing can still stop its check. */
		async cancel({ bin, args }: { bin: string; args: string[] }) {
			await exec(bin, args, { cwd, timeout: 30_000 }).catch(() => {});
		},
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
					timedOut: isCheckTimeoutError(error, signal),
					disconnected: isConnectionLost(typeof error === 'object' ? error : null)
				};
			}
		}
	};
}
