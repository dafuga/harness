import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const NEUTRAL_TEST_UI_PART_HOST = 'test-render-worker';
const DISALLOWED_DEFAULT_NAMES = new Set(['remote-builder', 'localhost', '127.0.0.1']);
const HOST_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
const TESTER_ROLES = new Set(['spoke', 'runner']);
const PRIMARY_ROLES = new Set(['hub', 'primary']);

function validHostToken(value: unknown): string | undefined {
	return typeof value === 'string' && HOST_TOKEN_RE.test(value.trim()) ? value.trim() : undefined;
}

export type LocalTrackerProfile = { node?: string; role?: string; uiRenderHost?: string };
export type TrackerMachineEntry = { node: string; role?: string; status?: string };
export type UiPartHostDeps = {
	listTrackerMachines?: () => TrackerMachineEntry[] | undefined;
	retryDelaysMs?: readonly number[];
	sleepSync?: (ms: number) => void;
};

const DEFAULT_HOST_RETRY_DELAYS_MS = [10_000, 30_000, 60_000] as const;

function defaultSleepSync(ms: number): void {
	if (ms <= 0) return;
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

let cachedTrackerMachines: TrackerMachineEntry[] | undefined;

export function resetTrackerMachinesCacheForTests(): void {
	cachedTrackerMachines = undefined;
}

function listTrackerMachines(): TrackerMachineEntry[] | undefined {
	if (cachedTrackerMachines !== undefined) return cachedTrackerMachines;
	try {
		const res = spawnSync('tracker', ['machines', '--json'], { encoding: 'utf8', timeout: 5_000 });
		if (res.status !== 0 || !res.stdout) return undefined;
		const parsed: unknown = JSON.parse(res.stdout);
		if (!Array.isArray(parsed)) return undefined;
		const entries: TrackerMachineEntry[] = [];
		for (const item of parsed) {
			if (!item || typeof item !== 'object') continue;
			const rec = item as Record<string, unknown>;
			const node = validHostToken(rec['node']);
			if (!node) continue;
			entries.push({
				node,
				role: typeof rec['role'] === 'string' ? rec['role'].trim() : undefined,
				status: typeof rec['status'] === 'string' ? rec['status'].trim() : undefined
			});
		}
		if (entries.length > 0) cachedTrackerMachines = entries;
		return entries;
	} catch {
		return undefined;
	}
}

function readPlainJson(filePath: string): Record<string, unknown> | undefined {
	try {
		const st = lstatSync(filePath, { throwIfNoEntry: false });
		if (!st || !st.isFile() || st.isSymbolicLink()) return undefined;
		const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}

function readConfigJson(name: string): Record<string, unknown> | undefined {
	try {
		return readPlainJson(join(homedir(), '.config', 'harness', name));
	} catch {
		return undefined;
	}
}

export function readLocalTrackerProfile(): LocalTrackerProfile | undefined {
	const raw = readConfigJson('tracker.json');
	if (!raw) return undefined;
	return {
		node: validHostToken(raw.node),
		role: typeof raw.role === 'string' ? raw.role.trim() : undefined,
		uiRenderHost: validHostToken(raw.uiRenderHost)
	};
}

function readConfiguredRenderHostFromDisk(profile?: LocalTrackerProfile): string | undefined {
	return validHostToken(readConfigJson('ui-render-host.json')?.host) ?? profile?.uiRenderHost;
}

function failHost(message: string, code = 'UI_PART_TRANSPORT_FAILED'): never {
	throw Object.assign(new Error(message), { code, stage: 'host' });
}

function isKnownHostWorkTarget(target: string, machines: TrackerMachineEntry[]): boolean {
	const entry = machines.find((m) => m.node === target);
	if (!entry) return false;
	if (entry.role && PRIMARY_ROLES.has(entry.role.toLowerCase())) return false;
	return true;
}

/**
 * Resolve the transport TARGET host.
 * - Outside Vitest, requires explicit configuration (HARNESS_UI_REMOTE_HOST,
 *   ~/.config/harness/ui-render-host.json, or uiRenderHost in tracker.json).
 * - Never returns a made-up default in live mode, never targets the local hub,
 *   and verifies the target is a known non-primary tracker host-work target.
 */
export function resolveUiPartTransportHost(
	env: Record<string, string | undefined> = process.env,
	deps?: UiPartHostDeps
): string {
	const profile = readLocalTrackerProfile();
	const fromEnv = validHostToken(env['HARNESS_UI_REMOTE_HOST']);
	const fromDisk = readConfiguredRenderHostFromDisk(profile);
	const inVitest = env['VITEST'] === 'true';
	const candidate =
		fromEnv ??
		(inVitest && !deps?.listTrackerMachines ? NEUTRAL_TEST_UI_PART_HOST : fromDisk);
	if (!candidate) {
		failHost(
			'UI render host is not configured; set uiRenderHost in ~/.config/harness/tracker.json (or host in ~/.config/harness/ui-render-host.json) or pass HARNESS_UI_REMOTE_HOST'
		);
	}
	if (DISALLOWED_DEFAULT_NAMES.has(candidate.toLowerCase())) {
		failHost(`Invalid UI render host target: "${candidate}"`);
	}
	if (profile?.role && PRIMARY_ROLES.has(profile.role.toLowerCase()) && profile.node && candidate === profile.node) {
		failHost(`Transport target "${candidate}" cannot be the local hub host`);
	}
	if (!inVitest || deps?.listTrackerMachines) {
		const listFn = deps?.listTrackerMachines ?? listTrackerMachines;
		const runningUnderVitest = inVitest || '__vitest_worker__' in globalThis;
		const delays = deps?.retryDelaysMs ?? (runningUnderVitest ? [] : DEFAULT_HOST_RETRY_DELAYS_MS);
		const sleepFn = deps?.sleepSync ?? defaultSleepSync;
		let machines: TrackerMachineEntry[] | undefined;
		for (let attempt = 0; attempt <= delays.length; attempt++) {
			machines = listFn();
			if (machines) break;
			if (attempt < delays.length) sleepFn(delays[attempt]);
		}
		if (!machines) {
			failHost(
				`[stage=host] Cannot verify transport target "${candidate}" against tracker machines`,
				'E_HOST_VERIFICATION_FAILED'
			);
		}
		if (!isKnownHostWorkTarget(candidate, machines)) {
			failHost(`Transport target "${candidate}" is not a known tracker host-work target`);
		}
	}
	return candidate;
}

/** Non-throwing reader for module-level defaults; live execution still calls resolveUiPartTransportHost. */
export function resolveUiPartTransportHostOrEmpty(
	env: Record<string, string | undefined> = process.env,
	deps?: UiPartHostDeps
): string {
	try {
		return resolveUiPartTransportHost(env, deps);
	} catch {
		return '';
	}
}

/**
 * Verified local node name when this machine is the configured UI part tester host.
 * NEVER depends on any environment variable or os.hostname().
 * Requires a valid local ~/.config/harness/tracker.json with role === "spoke" | "runner"
 * (never "hub"/"primary"), a real node name (never a neutral default), AND an explicit
 * on-disk render host config (~/.config/harness/ui-render-host.json or tracker.json.uiRenderHost)
 * that matches profile.node. Unconfigured or conflicting = refused.
 */
export function localUiPartTesterHost(): string | undefined {
	const profile = readLocalTrackerProfile();
	if (!profile || !profile.node || !profile.role) return undefined;
	if (!TESTER_ROLES.has(profile.role.toLowerCase())) return undefined;
	if (DISALLOWED_DEFAULT_NAMES.has(profile.node.toLowerCase())) return undefined;
	const configured = readConfiguredRenderHostFromDisk(profile);
	if (!configured || configured !== profile.node) return undefined;
	return profile.node;
}

/** Human-readable reason when this machine is refused as a UI part tester host. */
export function uiPartTesterHostRefusalReason(): string | undefined {
	const profile = readLocalTrackerProfile();
	if (!profile || !profile.node || !profile.role) {
		return 'Missing or incomplete ~/.config/harness/tracker.json (node and role required)';
	}
	if (!TESTER_ROLES.has(profile.role.toLowerCase())) {
		return `Tracker profile role "${profile.role}" is not a UI render host role`;
	}
	if (DISALLOWED_DEFAULT_NAMES.has(profile.node.toLowerCase())) {
		return `Tracker profile node "${profile.node}" is a disallowed neutral default`;
	}
	const configured = readConfiguredRenderHostFromDisk(profile);
	if (!configured) {
		return 'UI render host is not configured on this machine; create ~/.config/harness/ui-render-host.json with {"host":"<node>"}';
	}
	if (configured !== profile.node) {
		return `Configured UI render host "${configured}" conflicts with local tracker node "${profile.node}"`;
	}
	return undefined;
}

/** "Am I the test computer?" — strictly profile + on-disk config, never env-driven. */
export function isUiPartTesterHost(): boolean {
	return localUiPartTesterHost() !== undefined;
}

/**
 * Module-load default host string that NEVER spawns external commands (safe on
 * both sender and remote test computer). Live sending still calls
 * resolveUiPartTransportHost(), which enforces tracker target verification.
 */
export function staticUiPartHostDefault(
	env: Record<string, string | undefined> = process.env
): string {
	if (env['VITEST'] === 'true') {
		return validHostToken(env['HARNESS_UI_REMOTE_HOST']) ?? NEUTRAL_TEST_UI_PART_HOST;
	}
	const local = localUiPartTesterHost();
	if (local) return local;
	return '';
}

/**
 * Verify that a screenshot proof's capturedHost is a legitimate remote render host.
 * On the test computer itself, matches localUiPartTesterHost() without calling tracker.
 * On the sending computer, accepts the configured target or any known non-primary
 * tracker runner (preserving v11/v12 receipts) while failing closed on primary/unknown hosts.
 */
export function isAllowedUiScreenshotHost(
	capturedHost: string,
	env: Record<string, string | undefined> = process.env,
	deps?: UiPartHostDeps
): boolean {
	const token = validHostToken(capturedHost);
	if (!token || DISALLOWED_DEFAULT_NAMES.has(token.toLowerCase())) return false;
	const localTester = localUiPartTesterHost();
	if (localTester && token === localTester) return true;
	const profile = readLocalTrackerProfile();
	if (profile?.role && PRIMARY_ROLES.has(profile.role.toLowerCase()) && profile.node && token === profile.node) {
		return false;
	}
	const inVitest = env['VITEST'] === 'true';
	if (inVitest && !deps?.listTrackerMachines) {
		const envHost = validHostToken(env['HARNESS_UI_REMOTE_HOST']);
		const diskHost = readConfiguredRenderHostFromDisk(profile);
		return (
			token === NEUTRAL_TEST_UI_PART_HOST ||
			(Boolean(envHost) && token === envHost) ||
			(Boolean(diskHost) && token === diskHost)
		);
	}
	const configured = resolveUiPartTransportHostOrEmpty(env, deps);
	if (configured && token === configured) return true;
	const machines = (deps?.listTrackerMachines ?? listTrackerMachines)();
	return Boolean(machines && isKnownHostWorkTarget(token, machines));
}
