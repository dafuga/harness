import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readLocalTrackerProfile } from './factoryRunUiPartHost';
import { uiPartTransportQuoted } from './factoryRunUiPartTransport';
import { checkUiPartCommandCommit } from './factoryRunUiPartTransportPlan';
import type { RemoteBuildHostProbeResult } from './factoryRunRemoteBuildHost.types';

export const REMOTE_BUILD_STAGE_ROOT = '.cache/harness-remote-builds';
export const REMOTE_BUILD_DEFAULT_REPO_DIR = '.cache/harness-remote-builds/repo';
export const REMOTE_BUILD_CLI_ENTRY = 'src/cli/index.ts';
export const REMOTE_BUILD_RELEASED_REF = 'refs/heads/slot-fix/combined-5';
export const REMOTE_BUILD_LOAD_LIMIT = 15;
export const REMOTE_BUILD_DEFAULT_CONCURRENCY = 2;

export function resolveRemoteBuildConcurrency(
	explicit?: number,
	env: Record<string, string | undefined> = process.env
): number {
	const raw = explicit ?? (env['HARNESS_REMOTE_BUILD_CONCURRENCY'] ? Number(env['HARNESS_REMOTE_BUILD_CONCURRENCY']) : REMOTE_BUILD_DEFAULT_CONCURRENCY);
	if (Number.isInteger(raw) && raw >= 1 && raw <= 4) return raw;
	throw coded('E_INVALID_BUILD_CONCURRENCY', `Invalid remote build concurrency "${String(raw)}" (expected integer 1..4)`);
}

/** Portable POSIX mkdir-based lock helpers to serialize .git ref/fetch operations across concurrent MB2 builds. */
export function buildRemoteGitLockHelpers(): string[] {
	return [
		`GIT_LOCK_DIR="$HOME/${REMOTE_BUILD_STAGE_ROOT}/.git-ops.lock"`,
		'GIT_LOCK_HELD=0',
		'acquire_git_lock() {',
		`  mkdir -p "$HOME/${REMOTE_BUILD_STAGE_ROOT}"`,
		'  tries=0',
		'  while ! mkdir "$GIT_LOCK_DIR" 2>/dev/null; do',
		'    if [ -f "$GIT_LOCK_DIR/pid" ]; then',
		'      old_pid=$(cat "$GIT_LOCK_DIR/pid" 2>/dev/null || true)',
		'      if [ -n "$old_pid" ] && ! kill -0 "$old_pid" 2>/dev/null; then',
		'        rm -rf "$GIT_LOCK_DIR" 2>/dev/null || true',
		'        continue',
		'      fi',
		'    fi',
		'    tries=$((tries + 1))',
		'    if [ "$tries" -ge 300 ]; then',
		'      echo "E_GIT_LOCK_TIMEOUT: timed out waiting for $GIT_LOCK_DIR" >&2',
		'      exit 96',
		'    fi',
		'    sleep 0.2',
		'  done',
		'  printf "%s\\n" "$$" > "$GIT_LOCK_DIR/pid"',
		'  GIT_LOCK_HELD=1',
		'}',
		'release_git_lock() {',
		'  if [ "$GIT_LOCK_HELD" = "1" ]; then',
		'    rm -rf "$GIT_LOCK_DIR" 2>/dev/null || true',
		'    GIT_LOCK_HELD=0',
		'  fi',
		'}'
	];
}

/** Portable per-item lock preventing two concurrent MB2 builds from racing on refs/heads/build/<item>. */
export function buildRemoteItemLockLines(item: string, remoteRunId: string): string[] {
	const safeItem = item.replace(/[^A-Za-z0-9_-]/g, '_');
	return [
		`ITEM_LOCK_DIR="$HOME/${REMOTE_BUILD_STAGE_ROOT}/.item-${safeItem}.lock"`,
		'ITEM_LOCK_HELD=0',
		`mkdir -p "$HOME/${REMOTE_BUILD_STAGE_ROOT}"`,
		'if ! mkdir "$ITEM_LOCK_DIR" 2>/dev/null; then',
		'  old_pid=$(cat "$ITEM_LOCK_DIR/pid" 2>/dev/null || true)',
		'  if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then',
		`    echo "E_ITEM_ALREADY_BUILDING: item=${safeItem} already held by pid=$old_pid" >&2`,
		'    exit 98',
		'  fi',
		'  rm -rf "$ITEM_LOCK_DIR" 2>/dev/null || true',
		'  if ! mkdir "$ITEM_LOCK_DIR" 2>/dev/null; then',
		`    echo "E_ITEM_ALREADY_BUILDING: item=${safeItem} lock race" >&2`,
		'    exit 98',
		'  fi',
		'fi',
		'printf "%s\\n" "$$" > "$ITEM_LOCK_DIR/pid"',
		`printf "%s\\n" ${quoted(remoteRunId)} > "$ITEM_LOCK_DIR/run-id"`,
		'ITEM_LOCK_HELD=1'
	];
}

const HOST_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
const DISALLOWED_HOSTS = new Set(['remote-builder', 'localhost', '127.0.0.1']);
const PRIMARY_ROLES = new Set(['hub', 'primary']);
const HYDROGEN_MODEL_RE = /^gemini-4-hydrogen(?::(?:low|medium|high|xhigh))?$/;
const REMOTE_BUILD_FOLDER_RE =
	/^\.cache\/harness-remote-builds\/build-[a-f0-9]{12}-[a-f0-9]{12}$/;
const REMOTE_BUILD_REPO_RE =
	/^\.cache\/harness-remote-builds\/[A-Za-z0-9][\w.-]*(?:\/[A-Za-z0-9][\w.-]*)*$/;
const SECRET_FILE_RE = /^(?:\.env(?:\..+)?|auth\.json|id_rsa|id_ed25519|.*\.secret|.*\.pem|.*\.key)$/i;

const quoted = uiPartTransportQuoted;

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

export function assertSafeRemoteBuildHost(
	host: string,
	env: Record<string, string | undefined> = process.env
): string {
	const clean = typeof host === 'string' ? host.trim() : '';
	if (!HOST_TOKEN_RE.test(clean) || DISALLOWED_HOSTS.has(clean.toLowerCase())) {
		throw coded('E_INVALID_BUILD_HOST', `Invalid remote build host "${host}"`);
	}
	const profile = readLocalTrackerProfile();
	if (
		profile?.role &&
		PRIMARY_ROLES.has(profile.role.toLowerCase()) &&
		profile.node &&
		clean === profile.node
	) {
		throw coded('E_INVALID_BUILD_HOST', `Remote build host "${clean}" cannot be the local hub`);
	}
	if (clean === 'dcnuc3' && env['HARNESS_ALLOW_NUC_TEST_HOST'] !== '1') {
		throw coded('E_BUILD_HOST_NOT_RELEASED', 'Host "dcnuc3" is disabled until explicitly released');
	}
	return clean;
}

export function assertRemoteBuildHydrogenModel(model: string): string {
	const clean = typeof model === 'string' ? model.trim() : '';
	if (!HYDROGEN_MODEL_RE.test(clean)) {
		throw coded(
			'E_BUILD_HOST_MODEL_REFUSED',
			`Remote --build-host only supports gemini-4-hydrogen (got "${model}"); Ember stays on this Mac`
		);
	}
	return clean;
}

export function requireHostWorkLeaseRunId(
	env: Record<string, string | undefined> = process.env
): string {
	const runId = env['TRACKER_RUN_ID']?.trim();
	if (!runId || !/^[1-9]\d*$/.test(runId)) {
		throw coded(
			'E_HOST_WORK_LEASE_REQUIRED',
			'Refused: --build-host requires a managed TRACKER_RUN_ID for tracker host-work ssh; direct ssh is forbidden'
		);
	}
	return runId;
}

export function assertSafeRemoteBuildRunFolder(relFolder: string): string {
	if (
		typeof relFolder !== 'string' ||
		relFolder.startsWith('/') ||
		relFolder.includes('..') ||
		relFolder.includes('\0') ||
		!REMOTE_BUILD_FOLDER_RE.test(relFolder)
	) {
		throw coded('E_UNSAFE_REMOTE_BUILD_FOLDER', `Remote build folder refused: "${relFolder}"`);
	}
	return relFolder;
}

/** Remote builds and checks must run only in our own clean folder, never ~/projects/harness. */
export function assertSafeRemoteBuildRepoDir(repoDir: string): string {
	if (
		typeof repoDir !== 'string' ||
		repoDir.startsWith('/') ||
		repoDir.includes('..') ||
		repoDir.includes('\0') ||
		repoDir === 'projects/harness' ||
		!REMOTE_BUILD_REPO_RE.test(repoDir)
	) {
		throw coded(
			'E_UNSAFE_REMOTE_BUILD_REPO',
			`Remote build repo dir refused: "${repoDir}" (must be our own folder under ${REMOTE_BUILD_STAGE_ROOT}/, never projects/harness)`
		);
	}
	return repoDir;
}

export function assertExpectedFullCommit(commit: string): string {
	try {
		return checkUiPartCommandCommit(commit);
	} catch {
		throw coded('E_INVALID_COMMIT', `Expected full 40/64-char commit hash (got "${commit}")`);
	}
}

/**
 * Resolve the expected full commit hash: explicit --commit first, otherwise the released ref
 * (slot-fix/combined-5), NEVER the moving HEAD of the shared working tree.
 */
export function resolveExpectedRemoteCommit(cwd: string, explicitCommit?: string): string {
	if (explicitCommit?.trim()) {
		return assertExpectedFullCommit(explicitCommit.trim());
	}
	try {
		const raw = execFileSync('git', ['-C', cwd, 'rev-parse', '--verify', REMOTE_BUILD_RELEASED_REF], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		return assertExpectedFullCommit(raw);
	} catch {
		throw coded(
			'E_EXPECTED_COMMIT_REQUIRED',
			`Specify --commit <full-hash> or ensure released ref "${REMOTE_BUILD_RELEASED_REF}" exists; moving HEAD is refused`
		);
	}
}

export function assertNoSecretFilesInDir(dir: string): void {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (SECRET_FILE_RE.test(entry.name) || entry.name === '.ssh') {
			throw coded('E_SECRET_COPY_REFUSED', `Refused to copy sign-in/secret file "${entry.name}"`);
		}
		if (entry.isDirectory()) assertNoSecretFilesInDir(join(dir, entry.name));
	}
}

export function buildHostWorkSshArgv(host: string, remoteCmd: string): string[] {
	return [
		'tracker',
		'host-work',
		'ssh',
		host,
		'--',
		'ssh',
		'-o',
		'BatchMode=yes',
		'-o',
		'ConnectTimeout=10',
		host,
		remoteCmd
	];
}

export function buildSafeRemoteBuildRsyncArgv(
	host: string,
	source: string,
	dest: string
): string[] {
	return [
		'tracker',
		'host-work',
		'ssh',
		host,
		'--',
		'rsync',
		'-rt',
		'--exclude=.env',
		'--exclude=.env.*',
		'--exclude=*.secret',
		'--exclude=auth.json',
		'--exclude=.ssh',
		'-e',
		'ssh -o BatchMode=yes -o ConnectTimeout=10',
		source,
		dest
	];
}

export function buildSafeRemoteBuildCleanupCmd(relFolder: string): string {
	const safe = assertSafeRemoteBuildRunFolder(relFolder);
	const homeDir = `"$HOME/${safe}"`;
	return (
		`case ${homeDir} in "$HOME/.cache/harness-remote-builds/build-"*)` +
		` [ ! -L ${homeDir} ] && rm -rf -- ${homeDir} ;; *) exit 6 ;; esac`
	);
}

/**
 * Verify remote computer identity before running any remote command.
 * Wrong computer name -> exit 97 immediately, nothing executed.
 */
export function buildRemoteHostIdentityGuardLines(expectedHost: string): string[] {
	return [
		'actual_host=$(sed -n \'s/.*"node"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' "$HOME/.config/harness/tracker.json" 2>/dev/null | head -n 1)',
		'[ -n "$actual_host" ] || actual_host=$(hostname -s 2>/dev/null || hostname 2>/dev/null || true)',
		`[ "$actual_host" = ${quoted(expectedHost)} ] || { echo "E_WRONG_REMOTE_HOST: expected=${expectedHost} actual=$actual_host" >&2; exit 97; }`
	];
}

/** Single read-only probe script (no account data printed, full HEAD hash + clean status + host identity guard). */
export function buildRemoteBuildProbeScript(
	expectedHost: string,
	remoteRepoDir = REMOTE_BUILD_DEFAULT_REPO_DIR
): string {
	const repo = assertSafeRemoteBuildRepoDir(remoteRepoDir);
	const script = [
		...buildRemoteHostIdentityGuardLines(expectedHost),
		'export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
		'agy_ok=0',
		'if command -v agy >/dev/null 2>&1 && agy usage --json >/dev/null 2>&1; then agy_ok=1; fi',
		'load_raw=$(sysctl -n vm.loadavg 2>/dev/null | tr -d "{}" || awk "{print \\$1, \\$2, \\$3}" /proc/loadavg)',
		'cores=$(sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || echo 0)',
		'free_gb=$(df -Pk / | awk "NR==2 {printf \\"%.1f\\", \\$4/1048576}")',
		'bun_ver=$(bun --version 2>/dev/null || echo missing)',
		`slot_dir="$HOME/${REMOTE_BUILD_STAGE_ROOT}"`,
		'slot_exists=0; slot_entries=0',
		'if [ -d "$slot_dir" ]; then slot_exists=1; slot_entries=$(ls -1A "$slot_dir" 2>/dev/null | wc -l | tr -d " "); fi',
		`repo_head=$(git -C "$HOME/${repo}" rev-parse HEAD 2>/dev/null || echo missing)`,
		`repo_clean=0; if [ "$repo_head" != "missing" ] && [ -z "$(git -C "$HOME/${repo}" --no-optional-locks status --porcelain 2>/dev/null)" ]; then repo_clean=1; fi`,
		`cli_entry_ok=0; if [ -f "$HOME/${repo}/${REMOTE_BUILD_CLI_ENTRY}" ]; then cli_entry_ok=1; fi`,
		'printf "RAN_ON=%s\\nAGY_SIGNED_IN=%s\\nLOAD=%s\\nCORES=%s\\nFREE_DISK_GB=%s\\nBUN=%s\\nSLOT_EXISTS=%s\\nSLOT_ENTRIES=%s\\nREPO_HEAD=%s\\nREPO_CLEAN=%s\\nCLI_ENTRY_OK=%s\\n" "$actual_host" "$agy_ok" "$load_raw" "$cores" "$free_gb" "$bun_ver" "$slot_exists" "$slot_entries" "$repo_head" "$repo_clean" "$cli_entry_ok"'
	].join('\n');
	return `/bin/bash -c ${quoted(script)}`;
}

export function parseRemoteBuildProbeOutput(
	host: string,
	stdout: string
): RemoteBuildHostProbeResult {
	const kv = new Map<string, string>();
	for (const line of stdout.split(/\r?\n/)) {
		const idx = line.indexOf('=');
		if (idx <= 0) continue;
		kv.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
	}
	const ranOn = kv.get('RAN_ON') ?? '';
	if (ranOn !== host) {
		throw coded(
			'E_WRONG_REMOTE_HOST',
			`Probe ran on "${ranOn || 'unknown'}" instead of expected host "${host}"`
		);
	}
	const loads = (kv.get('LOAD') ?? '').trim().split(/\s+/).map(Number);
	const load1 = Number.isFinite(loads[0]) ? loads[0] : Number.NaN;
	const load5 = Number.isFinite(loads[1]) ? loads[1] : Number.NaN;
	const load15 = Number.isFinite(loads[2]) ? loads[2] : Number.NaN;
	const cores = Number(kv.get('CORES') ?? '0') || 0;
	const freeDiskGb = Number(kv.get('FREE_DISK_GB') ?? '0') || 0;
	const agySignedIn = kv.get('AGY_SIGNED_IN') === '1';
	const loadBelow15 = Number.isFinite(load1) && load1 < REMOTE_BUILD_LOAD_LIMIT;
	const repoHead = kv.get('REPO_HEAD') ?? 'missing';
	const repoClean = kv.get('REPO_CLEAN') === '1';
	return {
		ok: agySignedIn && loadBelow15 && (kv.get('BUN') ?? 'missing') !== 'missing' && repoHead !== 'missing',
		host,
		ranOn,
		agySignedIn,
		load1,
		load5,
		load15,
		cores,
		loadBelow15,
		freeDiskGb,
		bunVersion: kv.get('BUN') ?? 'missing',
		slotFolder: `$HOME/${REMOTE_BUILD_STAGE_ROOT}`,
		slotFolderExists: kv.get('SLOT_EXISTS') === '1',
		slotFolderEntries: Number(kv.get('SLOT_ENTRIES') ?? '0') || 0,
		repoHead,
		repoClean
	};
}
