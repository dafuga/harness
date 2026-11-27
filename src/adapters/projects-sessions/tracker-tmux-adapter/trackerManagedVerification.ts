// @harness-uid u_fyf7e7kyi5
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { existsSync, realpathSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerVerifyResult } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { ManagedProviderDockerAdapter } from '../../agents-providers/ManagedProviderDockerAdapter';
import type {
	TrackerManagedProfiles,
	TrackerManagedReceipt
} from './trackerManagedHostLauncher.types';
import {
	checkTrackerManagedReceipt,
	trackerManagedEvidence,
	trackerManagedToken,
	trackerManagedWorkingDirectory
} from './trackerManagedLaunchReceipt';

const verifyTimeout = 30 * 60_000;
const keptOutput = 8 * 1024;
const drainGrace = 1000;

/** Select the verifier from the private launch receipt, including after a service restart. */
export function trackerManagedVerification(
	directory: string,
	profiles: TrackerManagedProfiles,
	platform: typeof process.platform
) {
	return async (
		run: TrackerRunReceipt,
		command: string,
		signal: AbortSignal
	): Promise<TrackerVerifyResult> => {
		signal.throwIfAborted();
		const key = attemptKey(run);
		const attempt = join(directory, trackerManagedToken(run.node, key));
		const receipt = checkTrackerManagedReceipt(attempt, run.node, key);
		if (receipt?.runId !== run.id || receipt.itemId !== run.item_id)
			return { code: 1, output: 'the run has no matching managed attempt receipt' };
		const worktree = trackerManagedWorkingDirectory(directory, run.node, key);
		if (!existsSync(worktree)) return { code: 1, output: 'the run worktree is missing' };
		const lifetime = AbortSignal.any([signal, AbortSignal.timeout(verifyTimeout)]);
		const detached = join(attempt, 'worktree');
		const runtime = verificationRuntime(receipt, worktree !== detached);
		if (runtime === 'native' && platform === 'darwin' && profiles.native)
			return runNativeVerification(command, worktree, lifetime);
		const docker = profiles.docker;
		if (!docker || runtime !== docker.image)
			return { code: 1, output: 'cannot confirm the attempt’s original verification backend' };
		return runDockerVerification({ attempt, receipt, worktree, docker }, command, lifetime);
	};
}

async function runDockerVerification(
	{
		attempt,
		receipt,
		worktree,
		docker
	}: {
		attempt: string;
		receipt: TrackerManagedReceipt;
		worktree: string;
		docker: NonNullable<TrackerManagedProfiles['docker']>;
	},
	command: string,
	signal: AbortSignal
) {
	await waitForDockerExport(attempt, receipt, signal);
	const expected = join(attempt, 'worktree');
	if (worktree !== expected || realpathSync(worktree) !== expected)
		return { code: 1, output: 'the Docker attempt needs its own worktree' };
	return new ManagedProviderDockerAdapter().run(
		['/bin/sh', '-c', command],
		{
			cwd: worktree,
			image: docker.image,
			dockerHome: docker.profile,
			signal,
			discardChanges: true
		},
		(child) => {
			child.stdin.on('error', () => {});
			child.stdin.end();
			return collectVerification(child, signal);
		}
	);
}

/** In-place work and the Claude startup handshake were exclusive to native attempts. */
function verificationRuntime(receipt: TrackerManagedReceipt, inPlace: boolean) {
	if (receipt.verifyRuntime) return receipt.verifyRuntime;
	if (receipt.checkClaudeStartup ?? inPlace) return 'native';
	return undefined;
}

function runNativeVerification(command: string, cwd: string, signal: AbortSignal) {
	const child = spawn('/bin/bash', ['-lc', command], {
		cwd,
		env: verifyEnvironment(),
		detached: true,
		stdio: ['ignore', 'pipe', 'pipe']
	});
	return collectVerification(child, signal);
}

/** The worker exits after its Docker volume has been exported to the attempt worktree. */
async function waitForDockerExport(
	attempt: string,
	receipt: TrackerManagedReceipt,
	signal: AbortSignal
) {
	for (;;) {
		signal.throwIfAborted();
		const session = trackerManagedEvidence(attempt, receipt, 'unknown');
		if (session?.exitCode === 0) return;
		if (session?.exitCode !== undefined)
			throw new Error('the Docker worker did not finish successfully');
		await sleep(500, undefined, { signal });
	}
}

function collectVerification(
	child: ChildProcessByStdio<Writable | null, Readable, Readable>,
	signal: AbortSignal
): Promise<TrackerVerifyResult> {
	return new Promise((resolve, reject) => {
		let output = '';
		const keep = (chunk: Buffer) => {
			output = (output + chunk.toString('utf8')).slice(-keptOutput);
		};
		child.stdout.on('data', keep);
		child.stderr.on('data', keep);
		const stop = () => killProcessGroup(child.pid);
		if (signal.aborted) stop();
		signal.addEventListener('abort', stop, { once: true });
		const settle = (code: number) => {
			signal.removeEventListener('abort', stop);
			if (signal.aborted) reject(signal.reason);
			else resolve({ code, output });
		};
		child.once('error', () => settle(1));
		child.once('exit', () => {
			stop();
			// A descendant that left the group can hold the pipes open.
			setTimeout(() => (child.stdout.destroy(), child.stderr.destroy()), drainGrace).unref();
		});
		child.once('close', (code) => settle(code ?? 1));
	});
}

function killProcessGroup(pid: number | undefined) {
	if (!pid) return;
	try {
		process.kill(-pid, 'SIGKILL');
	} catch {
		// The group has already exited.
	}
}

function verifyEnvironment(): Record<string, string> {
	return {
		HOME: homedir(),
		USER: userInfo().username,
		PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'
	};
}
