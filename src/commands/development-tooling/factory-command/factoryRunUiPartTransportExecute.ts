// Plan execution through an injected runner plus strict returned-proof
// verification. Without a runner this refuses instead of going live.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportDigest,
	uiPartTransportFail,
	uiPartTransportSha256
} from './factoryRunUiPartTransport';
import {
	checkUiPartTransportLocalRepoRoot,
	checkUiPartTransportRepoDir,
	checkUiPartTransportStageDir
} from './factoryRunUiPartTransportPlan';
import type {
	UiPartTransportManifest,
	UiPartTransportOutcome,
	UiPartTransportPlan,
	UiPartTransportRunner,
	UiPartTransportStepResult
} from './factoryRunUiPartTransport.types';

const fail = uiPartTransportFail;
const sha256 = uiPartTransportSha256;
const digest = uiPartTransportDigest;
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

function checkPlan(plan: UiPartTransportPlan) {
	const host = resolveUiPartTransportHost();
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

function verifyReturned(plan: UiPartTransportPlan): Record<string, unknown> {
	const returned = join(plan.stageDir, 'returned');
	const resultPath = join(returned, 'result.json');
	requireTransport(existsSync(resultPath), 'Missing returned result');
	let result: unknown;
	try {
		result = JSON.parse(readFileSync(resultPath, 'utf8'));
	} catch {
		fail('Returned result is not JSON');
	}
	requireTransport(isRecord(result), 'Returned result is not an object');
	requireTransport(
		result['ok'] === true && result['passed'] === true,
		'Returned proof did not pass'
	);
	const { manifest } = plan;
	for (const key of ['part', 'target', 'planSha256', 'codeSha256', 'rowSha256'] as const)
		requireTransport(result[key] === manifest[key], 'Returned proof mismatch: ' + key);
	const shots = result['screenshots'];
	requireTransport(Array.isArray(shots) && shots.length > 0, 'Returned proof lacks screenshots');
	for (const shot of shots) {
		requireTransport(isRecord(shot), 'Returned screenshot is malformed');
		const { path, sha256: shotHash } = shot;
		requireTransport(
			typeof path === 'string' &&
				/^part-[A-Za-z0-9]+\/[\w.-]+\.png$/.test(path) &&
				digest.test(String(shotHash)),
			'Returned screenshot path refused'
		);
		const file = join(returned, path);
		requireTransport(
			file.startsWith(returned + sep) && existsSync(file),
			'Returned screenshot missing'
		);
		requireTransport(
			sha256(readFileSync(file)) === shotHash,
			'Returned screenshot digest mismatch'
		);
		if (shot['fullPagePath'] !== undefined) {
			const fullPath = shot['fullPagePath'];
			const fullHash = shot['fullPageSha256'];
			requireTransport(
				typeof fullPath === 'string' &&
					/^part-[A-Za-z0-9]+\/[\w.-]+-full\.png$/.test(fullPath) &&
					digest.test(String(fullHash)),
				'Returned full-page screenshot path refused'
			);
			const fullFile = join(returned, fullPath);
			requireTransport(
				fullFile.startsWith(returned + sep) && existsSync(fullFile),
				'Returned full-page screenshot missing'
			);
			requireTransport(
				sha256(readFileSync(fullFile)) === fullHash,
				'Returned full-page screenshot digest mismatch'
			);
		}
	}
	return result;
}

/**
 * Run a built plan through an injected runner, then strictly re-verify the
 * returned proof hashes. Without a runner this refuses instead of going live.
 * Stops at the first failed step; later steps (incl. cleanup) do not run.
 */
export function redactUiPartTransportText(raw: string): string {
	const clean = raw
		.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED]')
		.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, '[REDACTED]')
		.replace(/\bMETA_API_KEY\b/g, '[REDACTED]')
		.replace(/\b(api[_-]?key\s*[:=]\s*)\S+/gi, '$1[REDACTED]')
		.replace(/\b(bearer\s+)[A-Za-z0-9._-]{6,}/gi, '$1[REDACTED]')
		.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]')
		.replace(/\s+/g, ' ')
		.trim();
	return clean.length > 600 ? clean.slice(0, 597) + '...' : clean;
}

const PUSH_LOCK_TIMEOUT_MS = 5 * 60_000;
const PUSH_LOCK_POLL_MS = 100;
const PUSH_LOCK_HEARTBEAT_MS = 5_000;
const PUSH_LOCK_ORPHAN_GRACE_MS = 10_000;
const PUSH_MAX_ATTEMPTS = 3;
const PUSH_RETRY_DELAY_MS = 1_500;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isPidAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err) {
		return (err as NodeJS.ErrnoException).code === 'EPERM';
	}
}

function isLockStale(lockDir: string): boolean {
	const pidFile = join(lockDir, 'owner.pid');
	try {
		const raw = readFileSync(pidFile, 'utf8').trim();
		const pid = Number(raw);
		return !isPidAlive(pid);
	} catch {
		try {
			const st = statSync(lockDir);
			return Date.now() - st.mtimeMs > PUSH_LOCK_ORPHAN_GRACE_MS;
		} catch {
			return false;
		}
	}
}

async function withHostPushLock<T>(host: string, lockRoot: string, fn: () => Promise<T>): Promise<T> {
	const safeHost = host.replace(/[^A-Za-z0-9._-]/g, '_');
	const lockDir = join(lockRoot, `harness-ui-push-lock-${safeHost}`);
	const pidFile = join(lockDir, 'owner.pid');
	const deadline = Date.now() + PUSH_LOCK_TIMEOUT_MS;
	let acquired = false;
	while (!acquired) {
		try {
			mkdirSync(lockDir);
			writeFileSync(pidFile, String(process.pid), 'utf8');
			acquired = true;
		} catch (err) {
			const code = (err as NodeJS.ErrnoException).code;
			if (code !== 'EEXIST') throw err;
			if (isLockStale(lockDir)) {
				try {
					rmSync(lockDir, { recursive: true, force: true });
				} catch {}
				continue;
			}
			if (Date.now() >= deadline) {
				fail(`Timed out waiting for push lock on ${host}`);
			}
			await sleep(PUSH_LOCK_POLL_MS);
		}
	}
	const heartbeat = setInterval(() => {
		try {
			const now = new Date();
			utimesSync(lockDir, now, now);
		} catch {}
	}, PUSH_LOCK_HEARTBEAT_MS);
	if (typeof heartbeat.unref === 'function') heartbeat.unref();
	try {
		return await fn();
	} finally {
		clearInterval(heartbeat);
		try {
			rmSync(lockDir, { recursive: true, force: true });
		} catch {}
	}
}

export async function executeUiPartTransport(
	plan: UiPartTransportPlan,
	run?: UiPartTransportRunner,
	options: {
		env?: Record<string, string | undefined>;
		pushLockRoot?: string;
		pushRetryDelayMs?: number;
		pushMaxAttempts?: number;
	} = {}
): Promise<UiPartTransportOutcome> {
	checkPlan(plan);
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
					if (retryDelayMs > 0) await sleep(retryDelayMs);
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
	const proof = verifyReturned(plan);
	return { manifest: plan.manifest, steps, proof };
}

const RETURNED_BOUND_DIGESTS = [
	'visualFixtureSha256',
	'stateSha256',
	'stateBatchSha256',
	'projectIdSha256'
] as const;

/** Verify returned proof digests match the staged manifest. */
export function verifyUiPartReturnedProof(
	manifest: UiPartTransportManifest,
	proof: Record<string, unknown>
): void {
	requireTransport(isRecord(proof), 'Returned result is not an object');
	requireTransport(proof['ok'] === true && proof['passed'] === true, 'Returned proof did not pass');
	for (const key of ['part', 'target', 'planSha256', 'codeSha256', 'rowSha256'] as const)
		requireTransport(proof[key] === manifest[key], 'Returned proof mismatch: ' + key);
	for (const key of RETURNED_BOUND_DIGESTS)
		requireTransport(proof[key] === manifest[key], 'Returned proof mismatch: ' + key);
}

export function checkShotBoundMeta(
	shot: Record<string, unknown>,
	manifest: UiPartTransportPlan['manifest']
) {
	if (manifest.stateSha256 && 'state' in shot)
		requireTransport(
			typeof shot['state'] === 'string' && sha256(shot['state']) === manifest.stateSha256,
			'Returned screenshot state mismatch'
		);
	if (manifest.projectIdSha256 && 'projectId' in shot)
		requireTransport(
			typeof shot['projectId'] === 'string' &&
				sha256(shot['projectId']) === manifest.projectIdSha256,
			'Returned screenshot projectId mismatch'
		);
}
