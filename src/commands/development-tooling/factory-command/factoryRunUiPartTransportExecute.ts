// Plan execution through an injected runner plus strict returned-proof
// verification. Without a runner this refuses instead of going live.
import { tmpdir } from 'node:os';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportDigest
} from './factoryRunUiPartTransport';
import type {
	UiPartTransportOutcome,
	UiPartTransportPlan,
	UiPartTransportRunner,
	UiPartTransportStepResult
} from './factoryRunUiPartTransport.types';
import {
	PUSH_MAX_ATTEMPTS,
	PUSH_RETRY_DELAY_MS,
	sleepTransport,
	withHostPushLock
} from './factoryRunUiPartTransportLock';
import {
	checkUiPartTransportLocalRepoRoot,
	checkUiPartTransportRepoDir,
	checkUiPartTransportStageDir
} from './factoryRunUiPartTransportPlan';
import {
	redactUiPartTransportText,
	verifyReturnedTransportResult
} from './factoryRunUiPartTransportProof';

export {
	checkShotBoundMeta,
	redactUiPartTransportText,
	verifyUiPartReturnedProof
} from './factoryRunUiPartTransportProof';

const digest = uiPartTransportDigest;
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

function checkPlan(plan: UiPartTransportPlan, expectedHost?: string) {
	const host = expectedHost ?? resolveUiPartTransportHost();
	requireTransport(isRecord(plan), 'Transport plan is not an object');
	requireTransport(plan.manifest?.host === host, 'Transport host refused');
	requireTransport(digest.test(String(plan.manifest?.codeSha256)), 'Transport manifest refused');
	checkUiPartTransportStageDir(plan.stageDir);
	checkUiPartTransportLocalRepoRoot(plan.localRepoRoot);
	checkUiPartTransportRepoDir(plan.remoteRepoDir);
	requireTransport(Array.isArray(plan.steps) && plan.steps.length === 6, 'Transport steps refused');
	for (const step of plan.steps) {
		const prefix = ['tracker', 'host-work', 'ssh', host, '--'];
		requireTransport(
			Array.isArray(step.argv) && prefix.every((value, index) => step.argv[index] === value),
			'Transport argv host refused'
		);
		requireTransport(!step.argv.some((arg) => arg === '--delete'), 'Delete flag refused');
		requireTransport(
			!step.argv.some((arg) => arg === '--force' || arg === '-f'),
			'Force flag refused'
		);
	}
}

/**
 * Run a built plan through an injected runner, then strictly re-verify the
 * returned proof hashes. Without a runner this refuses instead of going live.
 * Stops at the first failed step; later steps (incl. cleanup) do not run.
 */
export async function executeUiPartTransport(
	plan: UiPartTransportPlan,
	run?: UiPartTransportRunner,
	options: {
		host?: string;
		env?: Record<string, string | undefined>;
		pushLockRoot?: string;
		pushRetryDelayMs?: number;
		pushMaxAttempts?: number;
	} = {}
): Promise<UiPartTransportOutcome> {
	checkPlan(plan, options.host);
	requireTransport(typeof run === 'function', 'Live runner not provided; plan is dry-run only');
	const env = options.env ?? process.env;
	requireTransport(!env['META_API_KEY'], 'META_API_KEY must be unset (subscription only)');
	const steps: UiPartTransportStepResult[] = [];
	const lockRoot = options.pushLockRoot ?? tmpdir();
	const retryDelayMs = options.pushRetryDelayMs ?? PUSH_RETRY_DELAY_MS;
	const maxPushAttempts = Math.max(1, options.pushMaxAttempts ?? PUSH_MAX_ATTEMPTS);
	let planCommitPresentOnRemote = false;
	for (const step of plan.steps) {
		if (step.id === 'push-plan-commit' && planCommitPresentOnRemote) {
			steps.push({
				id: step.id,
				exitCode: 0,
				stdout: 'skipped: planCommit already present on remote',
				stderr: ''
			});
			continue;
		}
		const execStep = async () => {
			if (step.id !== 'push-plan-commit') return run([...step.argv]);
			return withHostPushLock(plan.manifest.host, lockRoot, async () => {
				let last = await run([...step.argv]);
				for (let attempt = 1; last.exitCode !== 0 && attempt < maxPushAttempts; attempt += 1) {
					if (retryDelayMs > 0) await sleepTransport(retryDelayMs);
					last = await run([...step.argv]);
				}
				return last;
			});
		};
		const result = await execStep();
		steps.push({ id: step.id, ...result });
		if (step.id === 'mkdir-remote' && result.exitCode === 0) {
			planCommitPresentOnRemote = /\bHARNESS_PLAN_COMMIT_PRESENT=1\b/.test(result.stdout);
		}
		if (result.exitCode !== 0) {
			const stderr = redactUiPartTransportText(result.stderr || result.stdout);
			throw Object.assign(new Error('Transport step failed: ' + step.id), {
				code: 'UI_PART_TRANSPORT_FAILED',
				transportStep: step.id,
				exitCode: result.exitCode,
				stderr
			});
		}
	}
	const proof = verifyReturnedTransportResult(plan);
	return { manifest: plan.manifest, steps, proof };
}
