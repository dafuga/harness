// Primary-side runner for the remote UI part transport. Spawns only
// the pinned tracker host-work argv (no shell), strips META_API_KEY from the
// child env, stages a hash-verified bundle, executes the fixed plan and
// copies the re-verified screenshots back under the caller's run directory.
import { existsSync } from 'node:fs';
import { isTestHostUnreachableError, runWithTestHostFailover } from './factoryRunTestHostPool';
import type { TestHostEntry, TestHostPoolOptions } from './factoryRunTestHostPool.types';
import { isTrackerTransientError } from './factoryRunTrackerRetry';
import { copyFailedUiPartShots, copyReturnedUiPartShots } from './factoryRunUiPartLocalCopy';
import {
	createSingleSshTrackerRunner,
	executeUiPartSingleSshTransport,
	type SingleSshRunner
} from './factoryRunUiPartSingleSsh';
import {
	createTrackerUiPartRunner,
	isSingleSshFallbackableTransportError
} from './factoryRunUiPartTrackerRunner';
import type { UiPartTransportInput, UiPartTransportRunner } from './factoryRunUiPartTransport.types';
import { executeUiPartTransport } from './factoryRunUiPartTransportExecute';
import { disposeUiPartStage, stageUiPartBundle } from './factoryRunUiPartTransportPlan';

export type {
	BoundUiPartTesterDeps,
	UiPartCommand,
	UiPartCommandOptions
} from './factoryRunUiPartLocalRunner.types';
export {
	createTrackerUiPartRunner,
	isSingleSshFallbackableTransportError,
	uiPartTransportInputFromBag
} from './factoryRunUiPartTrackerRunner';

const REMOTE_TRANSIENT_MAX_ATTEMPTS = 3;

/** Stage, execute over remote render host and copy verified screenshots home. Stage always disposed. */
export async function runUiPartOverTransport(
	input: UiPartTransportInput,
	options: {
		outDir: string;
		localRepoRoot?: string;
		runner?: UiPartTransportRunner;
		singleSshRunner?: SingleSshRunner;
		remoteRepoDir?: string;
		commandCommit?: string;
		env?: Record<string, string | undefined>;
		hostPool?: TestHostPoolOptions;
	}
): Promise<Record<string, unknown>> {
	const env = options.env ?? process.env;
	const usePool = Boolean(options.hostPool) || (!options.runner && !options.singleSshRunner);
	if (!usePool) {
		return runUiPartOnHost(input, options, env);
	}
	const { result, host, triedHosts } = await runWithTestHostFailover(
		{ capability: 'render', env, ...options.hostPool },
		(lease) => runUiPartOnHost(input, options, env, lease.entry)
	);
	return { ...result, host, testHost: host, triedHosts };
}

async function runUiPartOnHost(
	input: UiPartTransportInput,
	options: {
		outDir: string;
		localRepoRoot?: string;
		runner?: UiPartTransportRunner;
		singleSshRunner?: SingleSshRunner;
		remoteRepoDir?: string;
		commandCommit?: string;
	},
	env: Record<string, string | undefined>,
	target?: TestHostEntry
): Promise<Record<string, unknown>> {
	const host = target?.host;
	const sshConfig = target?.sshConfig;
	const runAsUser = target?.runAsUser;
	const remoteRepoDir = options.remoteRepoDir ?? target?.remoteRepoDir;
	const planBareRepoDir = target?.remotePlanBareRepoDir;
	const legacyRunner = options.runner ?? createTrackerUiPartRunner({ host, env });
	const useSingleSshDefault =
		Boolean(options.commandCommit) && (Boolean(options.singleSshRunner) || !options.runner);

	if (useSingleSshDefault && options.commandCommit) {
		const singleRunner = options.singleSshRunner ?? createSingleSshTrackerRunner({ env });
		const staged = stageUiPartBundle(input, {
			host,
			sshConfig,
			runAsUser,
			localRepoRoot: options.localRepoRoot,
			remoteRepoDir,
			planBareRepoDir,
			commandCommit: options.commandCommit
		});
		let shouldFallback = false;
		try {
			const singleOut = await executeUiPartSingleSshTransport(staged.plan, singleRunner, {
				commandCommit: options.commandCommit,
				sshConfig,
				runAsUser,
				planBareRepoDir,
				env
			});
			return {
				...copyReturnedUiPartShots(staged.plan, singleOut.proof, options.outDir),
				testHost: staged.plan.manifest.host,
				transportRoute: 'single-ssh'
			};
		} catch (singleErr) {
			copyFailedUiPartShots(staged.stageDir, options.outDir);
			if (target && isTestHostUnreachableError(singleErr)) throw singleErr;
			if (!isSingleSshFallbackableTransportError(singleErr)) throw singleErr;
			shouldFallback = true;
		} finally {
			if (existsSync(staged.stageDir)) disposeUiPartStage(staged.stageDir);
		}
		if (shouldFallback && !runAsUser) {
			return runLegacyMultiSshLoop(
				input,
				{ ...options, remoteRepoDir },
				legacyRunner,
				env,
				'legacy-multi-ssh-fallback',
				target
			);
		}
	}
	if (runAsUser) {
		throw Object.assign(
			new Error('Legacy multi-SSH (scp/rsync) is refused when runAsUser is set; use single-ssh'),
			{ code: 'UI_PART_TRANSPORT_FAILED', stage: 'host' }
		);
	}
	return runLegacyMultiSshLoop(
		input,
		{ ...options, remoteRepoDir },
		legacyRunner,
		env,
		'legacy-multi-ssh',
		target
	);
}

async function runLegacyMultiSshLoop(
	input: UiPartTransportInput,
	options: {
		outDir: string;
		localRepoRoot?: string;
		remoteRepoDir?: string;
		commandCommit?: string;
	},
	runner: UiPartTransportRunner,
	env: Record<string, string | undefined>,
	transportRoute: 'legacy-multi-ssh' | 'legacy-multi-ssh-fallback',
	target?: TestHostEntry
): Promise<Record<string, unknown>> {
	for (let attempt = 1; attempt <= REMOTE_TRANSIENT_MAX_ATTEMPTS; attempt += 1) {
		const staged = stageUiPartBundle(input, {
			host: target?.host,
			sshConfig: target?.sshConfig,
			runAsUser: target?.runAsUser,
			localRepoRoot: options.localRepoRoot,
			remoteRepoDir: options.remoteRepoDir,
			planBareRepoDir: target?.remotePlanBareRepoDir,
			commandCommit: options.commandCommit
		});
		try {
			const outcome = await executeUiPartTransport(staged.plan, runner, {
				host: target?.host,
				env
			});
			return {
				...copyReturnedUiPartShots(staged.plan, outcome.proof, options.outDir),
				testHost: staged.plan.manifest.host,
				transportRoute
			};
		} catch (error) {
			const transportStep = error instanceof Error ? (error as { transportStep?: string }).transportStep : undefined;
			const stderr = error instanceof Error ? String((error as { stderr?: unknown }).stderr ?? '') : '';
			if (
				attempt < REMOTE_TRANSIENT_MAX_ATTEMPTS &&
				transportStep === 'run-remote' &&
				isTrackerTransientError(stderr)
			) {
				continue;
			}
			const pullOut = staged.plan.steps.find((s) => s.id === 'fetch-result');
			if (pullOut && transportStep === 'run-remote') {
				try {
					await runner([...pullOut.argv]);
					copyFailedUiPartShots(staged.stageDir, options.outDir);
				} catch {
					/* best-effort failed screenshot retrieval */
				}
			}
			throw error;
		} finally {
			if (existsSync(staged.stageDir)) disposeUiPartStage(staged.stageDir);
		}
	}
	throw new Error('Transport exhausted attempts');
}
