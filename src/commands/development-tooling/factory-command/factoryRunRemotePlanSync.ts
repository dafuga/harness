import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RemoteBuildHostExec } from './factoryRunRemoteBuildHost.types';
import {
	assertExpectedFullCommit,
	assertSafeRemoteBuildRepoDir,
	buildHostWorkSshArgv,
	buildRemoteHostIdentityGuardLines,
	buildSafeRemoteBuildRsyncArgv,
	REMOTE_BUILD_STAGE_ROOT
} from './factoryRunRemoteBuildHostSafety';
import { runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { uiPartTransportQuoted } from './factoryRunUiPartTransport';

const quoted = uiPartTransportQuoted;

export const DEFAULT_PIN_SOURCE_REPO = '/private/tmp/hub-build-pins/work';
const SAFE_PLAN_PATH_RE = /^(?:[\w-][\w.-]*\/)*[\w.-]+\.json$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

export interface RemotePlanPin {
	planCommit: string;
	planPath?: string;
	planSha256?: string;
}

export interface EnsureRemotePlanCommitOptions {
	host: string;
	runId: string;
	remoteRepoDir: string;
	pin: RemotePlanPin;
	cwd: string;
	pinSourceRepos?: readonly string[];
	exec: RemoteBuildHostExec;
	retryDelaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
	signal?: AbortSignal;
}

export interface EnsureRemotePlanCommitResult {
	planCommit: string;
	planRef: string;
	transferred: boolean;
	verifiedSha256?: string;
}

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

export function extractRemotePlanPin(inputs?: Record<string, unknown>): RemotePlanPin | undefined {
	if (!inputs || typeof inputs !== 'object') return undefined;
	const nested =
		inputs.pin && typeof inputs.pin === 'object' && !Array.isArray(inputs.pin)
			? (inputs.pin as Record<string, unknown>)
			: undefined;
	const pick = (key: string): string | undefined => {
		const raw = inputs[key] ?? nested?.[key];
		return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
	};
	const planCommit = pick('planCommit');
	if (!planCommit) return undefined;
	const safeCommit = assertExpectedFullCommit(planCommit);
	const planPath = pick('planPath');
	if (planPath && (!SAFE_PLAN_PATH_RE.test(planPath) || planPath.split('/').includes('..'))) {
		throw coded('E_INVALID_PLAN_PATH', `Unsafe planPath: "${planPath}"`);
	}
	const planSha256 = pick('planSha256');
	if (planSha256 && !SHA256_RE.test(planSha256)) {
		throw coded('E_PLAN_SHA_MISMATCH', `Invalid planSha256 format: "${planSha256}"`);
	}
	return { planCommit: safeCommit, ...(planPath ? { planPath } : {}), ...(planSha256 ? { planSha256 } : {}) };
}

function repoHasCommitReadOnly(repoDir: string, commit: string): boolean {
	if (!existsSync(repoDir)) return false;
	try {
		execFileSync('git', ['-C', repoDir, 'cat-file', '-e', `${commit}^{commit}`], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

/**
 * Create a single-commit git bundle into bundlePath WITHOUT writing anything into sourceRepo.
 * Uses a temporary bare repo to fetch from sourceRepo (strictly read-only on sourceRepo).
 */
export function createReadOnlyPlanBundle(
	sourceRepo: string,
	planCommit: string,
	bundlePath: string
): void {
	const planRef = `refs/harness/plans/${planCommit}`;
	const tmpBare = mkdtempSync(join(tmpdir(), 'harness-plan-bundle-bare-'));
	try {
		execFileSync('git', ['init', '--bare', '--quiet', tmpBare], { stdio: 'ignore' });
		execFileSync('git', ['-C', tmpBare, 'fetch', '--no-tags', '--quiet', sourceRepo, `${planCommit}:${planRef}`], {
			stdio: 'pipe'
		});
		execFileSync('git', ['-C', tmpBare, 'bundle', 'create', bundlePath, planRef], { stdio: 'pipe' });
	} finally {
		rmSync(tmpBare, { recursive: true, force: true });
	}
}

export function buildRemotePlanVerifyScript(
	host: string,
	remoteRepoDir: string,
	pin: RemotePlanPin
): string {
	const repo = assertSafeRemoteBuildRepoDir(remoteRepoDir);
	const lines = [
		'set -u',
		...buildRemoteHostIdentityGuardLines(host),
		`WORK_REPO="$HOME/${repo}"`,
		`if ! git -C "$WORK_REPO" cat-file -e ${quoted(pin.planCommit)}^{commit} 2>/dev/null; then`,
		'  printf "RAN_ON=%s\\nPLAN_COMMIT_PRESENT=0\\n" "$actual_host"',
		'  exit 0',
		'fi',
		'plan_sha=""',
		...(pin.planPath
			? [
					`if ! git -C "$WORK_REPO" cat-file -e ${quoted(`${pin.planCommit}:${pin.planPath}`)} 2>/dev/null; then`,
					`  echo "E_PLAN_SHA_MISMATCH: ${pin.planPath} missing at ${pin.planCommit}" >&2`,
					'  exit 43',
					'fi',
					`plan_sha=$(git -C "$WORK_REPO" show ${quoted(`${pin.planCommit}:${pin.planPath}`)} | (command -v sha256sum >/dev/null 2>&1 && sha256sum || shasum -a 256) | awk '{print $1}')`
				]
			: []),
		'printf "RAN_ON=%s\\nPLAN_COMMIT_PRESENT=1\\nPLAN_SHA=%s\\n" "$actual_host" "$plan_sha"'
	];
	return `/bin/bash -c ${quoted(lines.join('\n'))}`;
}

export function buildRemotePlanFetchScript(
	host: string,
	remoteRepoDir: string,
	planCommit: string,
	bundleRelPath: string
): string {
	const repo = assertSafeRemoteBuildRepoDir(remoteRepoDir);
	const planRef = `refs/harness/plans/${planCommit}`;
	const lines = [
		'set -eu',
		...buildRemoteHostIdentityGuardLines(host),
		`WORK_REPO="$HOME/${repo}"`,
		`BUNDLE="$HOME/${bundleRelPath}"`,
		`git -C "$WORK_REPO" fetch --no-tags "$BUNDLE" ${quoted(`${planRef}:${planRef}`)}`,
		'case "$BUNDLE" in "$HOME/.cache/harness-remote-builds/plan-"*.bundle) [ ! -L "$BUNDLE" ] && rm -f -- "$BUNDLE" ;; esac',
		'printf "RAN_ON=%s\\nPLAN_FETCHED=1\\n" "$actual_host"'
	];
	return `/bin/bash -c ${quoted(lines.join('\n'))}`;
}

function parseKv(stdout: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const line of stdout.split(/\r?\n/)) {
		const idx = line.indexOf('=');
		if (idx > 0) map.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
	}
	return map;
}

/**
 * Ensure pin.planCommit exists in ~/.cache/harness-remote-builds/repo under refs/harness/plans/<sha>
 * without changing the checked-out commit, and verify sha256(planPath) === planSha256 before any model call.
 */
export async function ensureRemotePlanCommit(
	options: EnsureRemotePlanCommitOptions
): Promise<EnsureRemotePlanCommitResult> {
	const { host, runId, remoteRepoDir, pin, cwd, exec, retryDelaysMs, sleep, signal } = options;
	const planRef = `refs/harness/plans/${pin.planCommit}`;
	const runLease = async (argv: string[], timeoutMs = 120_000) =>
		runTrackerHostWorkWithRetry(
			() =>
				exec('tracker', argv.slice(1), {
					cwd,
					env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId },
					timeoutMs,
					signal
				}),
			{ delaysMs: retryDelaysMs, sleep }
		);

	const checkRemote = async () => {
		const res = await runLease(
			buildHostWorkSshArgv(host, buildRemotePlanVerifyScript(host, remoteRepoDir, pin))
		);
		if (res.code === 97) throw coded('E_WRONG_REMOTE_HOST', res.stderr.trim() || 'Wrong remote host');
		if (res.code === 43) throw coded('E_PLAN_SHA_MISMATCH', res.stderr.trim() || 'planPath missing at planCommit');
		if (res.code !== 0) {
			throw coded('E_PLAN_COMMIT_MISSING', `Plan check failed on ${host} (exit ${res.code}): ${res.stderr.trim()}`);
		}
		const kv = parseKv(res.stdout.toString('utf8'));
		if (kv.get('RAN_ON') !== host) {
			throw coded('E_WRONG_REMOTE_HOST', `Plan check ran on "${kv.get('RAN_ON') ?? 'unknown'}" instead of "${host}"`);
		}
		return { present: kv.get('PLAN_COMMIT_PRESENT') === '1', sha: kv.get('PLAN_SHA') ?? '' };
	};

	let state = await checkRemote();
	let transferred = false;
	if (!state.present) {
		const candidates = options.pinSourceRepos ?? [cwd, DEFAULT_PIN_SOURCE_REPO];
		const sourceRepo = candidates.find((repo) => repoHasCommitReadOnly(repo, pin.planCommit));
		if (!sourceRepo) {
			throw coded(
				'E_PLAN_COMMIT_MISSING',
				`planCommit ${pin.planCommit} not found on ${host} or in local repos (${candidates.join(', ')})`
			);
		}
		const bundleRel = `${REMOTE_BUILD_STAGE_ROOT}/plan-${randomBytes(6).toString('hex')}.bundle`;
		const tmpDir = mkdtempSync(join(tmpdir(), 'harness-plan-bundle-'));
		try {
			const localBundle = join(tmpDir, 'plan.bundle');
			createReadOnlyPlanBundle(sourceRepo, pin.planCommit, localBundle);
			const pushRes = await runLease(
				buildSafeRemoteBuildRsyncArgv(host, localBundle, `${host}:${bundleRel}`),
				300_000
			);
			if (pushRes.code !== 0) {
				throw coded('E_PLAN_COMMIT_MISSING', `Failed to copy plan bundle to ${host}: ${pushRes.stderr.trim()}`);
			}
			const fetchRes = await runLease(
				buildHostWorkSshArgv(host, buildRemotePlanFetchScript(host, remoteRepoDir, pin.planCommit, bundleRel))
			);
			if (fetchRes.code !== 0) {
				throw coded('E_PLAN_COMMIT_MISSING', `Failed to fetch plan bundle on ${host}: ${fetchRes.stderr.trim()}`);
			}
			transferred = true;
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
		state = await checkRemote();
		if (!state.present) {
			throw coded('E_PLAN_COMMIT_MISSING', `planCommit ${pin.planCommit} still missing on ${host} after bundle fetch`);
		}
	}

	if (pin.planSha256 && pin.planPath && state.sha !== pin.planSha256) {
		throw coded(
			'E_PLAN_SHA_MISMATCH',
			`planPath ${pin.planPath} at ${pin.planCommit} has sha256=${state.sha || 'missing'}, expected ${pin.planSha256}`
		);
	}
	return {
		planCommit: pin.planCommit,
		planRef,
		transferred,
		...(state.sha ? { verifiedSha256: state.sha } : {})
	};
}
