// Single-SSH UI part transport: holds one tracker host-work lease for the
// entire try (/bin/bash, required HEAD parity check, plain mkdir + own-folder
// and own-ref EXIT/HUP/TERM cleanup, own-child termination, stdin/stdout tar
// with byte+sha256 + safe-entry validation before extract).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { UiPartCommand } from './factoryRunUiPartLocalRunner.types';
import type { SingleSshRunner } from './factoryRunUiPartSingleSsh.types';
import { buildSingleSshSpec } from './factoryRunUiPartSingleSshSpec';
import { extractVerifiedOutTar } from './factoryRunUiPartSingleSshTar';
import { runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { runSshWithConnectionRetry } from './factoryRunUiPartSshRetry';
import { requireUiPartTransport } from './factoryRunUiPartTransport';
import type { UiPartTransportPlan } from './factoryRunUiPartTransport.types';
import {
	redactUiPartTransportText,
	verifyUiPartReturnedProof
} from './factoryRunUiPartTransportExecute';

export type { SingleSshRunner, SingleSshSpec } from './factoryRunUiPartSingleSsh.types';
export { buildSingleSshSpec } from './factoryRunUiPartSingleSshSpec';
export { assertSafeTarEntries, extractVerifiedOutTar } from './factoryRunUiPartSingleSshTar';

const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

export function createSingleSshTrackerRunner(
	options: {
		command?: UiPartCommand;
		env?: Record<string, string | undefined>;
		cwd?: string;
		retryDelaysMs?: readonly number[];
		sshRetryDelaysMs?: readonly number[];
		sleep?: (ms: number) => Promise<void>;
	} = {}
): SingleSshRunner {
	const bounded = new BoundedCommandAdapter();
	const command: UiPartCommand =
		options.command ?? ((cmd, args, opts) => bounded.run(cmd, args, opts));
	return async (argv, stdin) => {
		const env = options.env ?? process.env;
		const runId = env['TRACKER_RUN_ID'];
		requireTransport(
			typeof runId === 'string' && /^[1-9]\d*$/.test(runId),
			'TRACKER_RUN_ID must be a positive integer'
		);
		const runOnce = () =>
			command('tracker', argv.slice(1), {
				cwd: options.cwd ?? process.cwd(),
				timeoutMs: 600_000,
				maxBuffer: 64 * 1024 * 1024,
				input: stdin,
				env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId }
			});
		const res = await runSshWithConnectionRetry(
			() =>
				runTrackerHostWorkWithRetry(runOnce, {
					delaysMs: options.retryDelaysMs,
					sleep: options.sleep
				}),
			{ delaysMs: options.sshRetryDelaysMs, sleep: options.sleep }
		);
		return { exitCode: res.code, stdout: res.stdout, stderr: res.stderr };
	};
}

export async function executeUiPartSingleSshTransport(
	plan: UiPartTransportPlan,
	runner: SingleSshRunner,
	options: {
		commandCommit: string;
		sshConfig?: string;
		runAsUser?: string;
		planBareRepoDir?: string;
		env?: Record<string, string | undefined>;
	}
): Promise<{ ok: true; proof: Record<string, unknown>; pushedPlan: boolean }> {
	const env = options.env ?? process.env;
	requireTransport(!env['META_API_KEY'], 'META_API_KEY must be unset (subscription only)');
	const spec = buildSingleSshSpec(plan, {
		commandCommit: options.commandCommit,
		sshConfig: options.sshConfig,
		runAsUser: options.runAsUser,
		planBareRepoDir: options.planBareRepoDir
	});
	const inTar = readFileSync(spec.inTarPath);
	let res = await runner([...spec.argv], inTar);
	let pushedPlan = false;
	if (res.exitCode === 42 && res.stderr.includes('HARNESS_PLAN_COMMIT_MISSING=1')) {
		const pushRes = await runner([...spec.pushArgv], Buffer.alloc(0));
		if (pushRes.exitCode !== 0) {
			throw Object.assign(new Error('Transport step failed: push-plan-commit'), {
				code: 'UI_PART_TRANSPORT_FAILED',
				transportStep: 'push-plan-commit',
				exitCode: pushRes.exitCode,
				stderr: redactUiPartTransportText(pushRes.stderr || pushRes.stdout.toString('utf8'))
			});
		}
		pushedPlan = true;
		res = await runner([...spec.argv], inTar);
	}
	const returnedDir = join(plan.stageDir, 'returned');
	if (res.stdout.byteLength > 0) {
		try {
			extractVerifiedOutTar(res.stdout, returnedDir);
		} catch (tarErr) {
			if (res.exitCode === 0) throw tarErr;
		}
	}
	if (res.exitCode !== 0) {
		throw Object.assign(new Error('Transport step failed: run-remote'), {
			code: 'UI_PART_TRANSPORT_FAILED',
			transportStep: 'run-remote',
			exitCode: res.exitCode,
			stderr: redactUiPartTransportText(res.stderr)
		});
	}
	const resultPath = join(returnedDir, 'result.json');
	requireTransport(existsSync(resultPath), 'Missing returned result');
	const proof = JSON.parse(readFileSync(resultPath, 'utf8')) as Record<string, unknown>;
	verifyUiPartReturnedProof(plan.manifest, proof);
	return { ok: true, proof, pushedPlan };
}
