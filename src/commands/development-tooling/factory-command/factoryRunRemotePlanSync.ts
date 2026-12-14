import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { RemoteBuildHostExec } from './factoryRunRemoteBuildHost.types';
import {
	assertExpectedFullCommit,
	assertSafeRemoteBuildRepoDir,
	buildHostWorkSshArgv,
	buildRemoteGitLockHelpers,
	buildRemoteHostIdentityGuardLines,
	buildSafeRemoteBuildRsyncArgv,
	REMOTE_BUILD_STAGE_ROOT
} from './factoryRunRemoteBuildHostSafety';
import { runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { uiPartTransportQuoted } from './factoryRunUiPartTransport';

const quoted = uiPartTransportQuoted;

export const DEFAULT_PIN_SOURCE_REPO = '/private/tmp/hub-build-pins/work';
export const MAX_REMOTE_BUNDLE_BYTES = 60 * 1024 * 1024;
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
	remoteBaseCommits: readonly string[];
	pin: RemotePlanPin;
	cwd: string;
	pinSourceRepos?: readonly string[];
	maxBundleBytes?: number;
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

function hasCommitInRepo(repoDir: string, commit: string): boolean {
	try {
		execFileSync('git', ['-C', repoDir, 'cat-file', '-e', `${commit}^{commit}`], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

function resolveGitObjectsDir(sourceRepo: string): string {
	const relOrAbs = execFileSync('git', ['-C', sourceRepo, 'rev-parse', '--git-path', 'objects'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
	return resolve(sourceRepo, relOrAbs);
}

function findSharedPrerequisiteBases(
	bareRepo: string,
	targetCommit: string,
	remoteBaseCommits: readonly string[]
): string[] {
	const prerequisites: string[] = [];
	const seen = new Set<string>();
	for (const rawBase of remoteBaseCommits) {
		const base = rawBase.trim();
		if (!/^[a-f0-9]{40,64}$/.test(base) || seen.has(base)) continue;
		if (!hasCommitInRepo(bareRepo, base)) continue;
		try {
			const mb = execFileSync('git', ['-C', bareRepo, 'merge-base', targetCommit, base], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore']
			}).trim();
			if (!mb) continue;
			if (mb === targetCommit) {
				throw coded(
					'E_EMPTY_DELTA',
					`Commit ${targetCommit} is already an ancestor of remote base ${base}; empty delta refused`
				);
			}
			if (!seen.has(mb)) {
				seen.add(mb);
				prerequisites.push(mb);
			}
		} catch (err) {
			if (err && typeof err === 'object' && (err as { code?: string }).code === 'E_EMPTY_DELTA') {
				throw err;
			}
		}
	}
	return prerequisites;
}

/**
 * Create a delta-only git bundle using objects/info/alternates to sourceRepo (ZERO copies,
 * ZERO writes to sourceRepo). Never falls back silently to the whole history: requires at
 * least one shared prerequisite base present on the remote host, enforces maxBundleBytes
 * (default 60 MB), and always removes its temporary bare repo (including on error/signal).
 */
export function createReadOnlyDeltaBundle(options: {
	sourceRepo: string;
	targetCommit: string;
	refName: string;
	remoteBaseCommits: readonly string[];
	bundlePath: string;
	maxBundleBytes?: number;
}): { bytes: number; prerequisites: string[] } {
	const { sourceRepo, targetCommit, refName, remoteBaseCommits, bundlePath } = options;
	const maxBytes = options.maxBundleBytes ?? MAX_REMOTE_BUNDLE_BYTES;
	const objectsDir = resolveGitObjectsDir(sourceRepo);
	const tmpBare = mkdtempSync(join(tmpdir(), 'harness-bundle-bare-'));
	const cleanupTmp = () => {
		try {
			rmSync(tmpBare, { recursive: true, force: true });
		} catch {
			/* ignore */
		}
	};
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	for (const sig of signals) process.on(sig, cleanupTmp);
	try {
		execFileSync('git', ['init', '--bare', '--quiet', tmpBare], { stdio: 'ignore' });
		mkdirSync(join(tmpBare, 'objects', 'info'), { recursive: true });
		writeFileSync(join(tmpBare, 'objects', 'info', 'alternates'), `${objectsDir}\n`, 'utf8');
		if (!hasCommitInRepo(tmpBare, targetCommit)) {
			throw coded('E_PLAN_COMMIT_MISSING', `Commit ${targetCommit} not found in ${sourceRepo}`);
		}
		const prerequisites = findSharedPrerequisiteBases(tmpBare, targetCommit, remoteBaseCommits);
		if (!prerequisites.length) {
			throw coded(
				'E_NO_COMMON_BASE',
				`Refused to pack full history for ${targetCommit}: no shared prerequisite commit found among remote bases [${remoteBaseCommits.join(', ')}]`
			);
		}
		execFileSync('git', ['-C', tmpBare, 'update-ref', refName, targetCommit], { stdio: 'pipe' });
		execFileSync(
			'git',
			['-C', tmpBare, 'bundle', 'create', bundlePath, refName, ...prerequisites.map((b) => `^${b}`)],
			{ stdio: 'pipe' }
		);
		const bytes = statSync(bundlePath).size;
		if (bytes > maxBytes) {
			rmSync(bundlePath, { force: true });
			throw coded(
				'E_BUNDLE_TOO_LARGE',
				`Delta bundle for ${targetCommit} is ${bytes} bytes (> limit ${maxBytes} bytes)`
			);
		}
		return { bytes, prerequisites };
	} finally {
		for (const sig of signals) process.off(sig, cleanupTmp);
		cleanupTmp();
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
		...buildRemoteGitLockHelpers(),
		'trap release_git_lock EXIT HUP INT TERM',
		`WORK_REPO="$HOME/${repo}"`,
		`BUNDLE="$HOME/${bundleRelPath}"`,
		'acquire_git_lock',
		`git -C "$WORK_REPO" fetch --no-tags "$BUNDLE" ${quoted(`${planRef}:${planRef}`)}`,
		'release_git_lock',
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
		const cleanupBundleDir = () => {
			try {
				rmSync(tmpDir, { recursive: true, force: true });
			} catch {
				/* ignore */
			}
		};
		const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
		for (const sig of signals) process.on(sig, cleanupBundleDir);
		try {
			const localBundle = join(tmpDir, 'plan.bundle');
			createReadOnlyDeltaBundle({
				sourceRepo,
				targetCommit: pin.planCommit,
				refName: planRef,
				remoteBaseCommits: options.remoteBaseCommits,
				bundlePath: localBundle,
				maxBundleBytes: options.maxBundleBytes
			});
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
			for (const sig of signals) process.off(sig, cleanupBundleDir);
			cleanupBundleDir();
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
