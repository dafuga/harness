import { lstatSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	readLocalTrackerProfile,
	resolveUiPartTransportHost,
	type UiPartHostDeps
} from './factoryRunUiPartHost';
import type { TestHostCapability, TestHostEntry } from './factoryRunTestHostPool.types';

export const DEFAULT_HOST_PLACES: Record<string, number> = {
	'harbor-mbp-2': 1,
	dcnuc3: 0
};
export const DEFAULT_POOL_STALE_SLOT_MS = 15 * 60_000;
export const DEFAULT_POOL_POLL_MS = 250;
export const DEFAULT_POOL_MAX_WAIT_MS = 10 * 60_000;

const HOST_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
const USER_TOKEN_RE = /^[a-z_][a-z0-9_-]{0,31}$/;
const REPO_DIR_RE = /^[A-Za-z0-9][\w.-]*(?:\/[A-Za-z0-9][\w.-]*)*$/;
const DISALLOWED_HOSTS = new Set(['remote-builder', 'localhost', '127.0.0.1']);
const PRIMARY_ROLES = new Set(['hub', 'primary']);
const VALID_CAPS = new Set<TestHostCapability>(['render', 'headless']);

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

function defaultPlaces(host: string): number {
	return DEFAULT_HOST_PLACES[host] ?? 1;
}

function parseCapabilities(raw: unknown): TestHostCapability[] {
	if (!Array.isArray(raw) || !raw.length) return ['render', 'headless'];
	const caps = raw.filter(
		(c): c is TestHostCapability => typeof c === 'string' && VALID_CAPS.has(c as TestHostCapability)
	);
	return caps.length ? [...new Set(caps)] : ['render', 'headless'];
}

function normalizeSshConfig(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const trimmed = raw.trim();
	if (!trimmed || /[\0\r\n]/.test(trimmed)) return undefined;
	if (trimmed.startsWith('~/')) return join(homedir(), trimmed.slice(2));
	return trimmed;
}

export function normalizeTestHostEntry(raw: unknown, localHubNode?: string): TestHostEntry | undefined {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
	const rec = raw as Record<string, unknown>;
	const host = typeof rec.host === 'string' ? rec.host.trim() : '';
	if (!HOST_TOKEN_RE.test(host) || DISALLOWED_HOSTS.has(host.toLowerCase())) return undefined;
	if (localHubNode && host === localHubNode) return undefined;
	const rawPlaces = typeof rec.places === 'number' ? Math.trunc(rec.places) : defaultPlaces(host);
	if (!Number.isInteger(rawPlaces) || rawPlaces < 0 || rawPlaces > 16) return undefined;
	const runAsUser =
		typeof rec.runAsUser === 'string' && USER_TOKEN_RE.test(rec.runAsUser.trim())
			? rec.runAsUser.trim()
			: undefined;
	const remoteRepoDir =
		typeof rec.remoteRepoDir === 'string' &&
		REPO_DIR_RE.test(rec.remoteRepoDir.trim()) &&
		!rec.remoteRepoDir.trim().split('/').includes('..')
			? rec.remoteRepoDir.trim()
			: undefined;
	const remotePlanBareRepoDir =
		typeof rec.remotePlanBareRepoDir === 'string' &&
		REPO_DIR_RE.test(rec.remotePlanBareRepoDir.trim()) &&
		!rec.remotePlanBareRepoDir.trim().split('/').includes('..') &&
		rec.remotePlanBareRepoDir.trim().startsWith('.cache/harness-ui-part-transport/')
			? rec.remotePlanBareRepoDir.trim()
			: undefined;
	const sshConfig = normalizeSshConfig(rec.sshConfig);
	return {
		host,
		places: rawPlaces,
		capabilities: parseCapabilities(rec.capabilities),
		...(sshConfig ? { sshConfig } : {}),
		...(runAsUser ? { runAsUser } : {}),
		...(remoteRepoDir ? { remoteRepoDir } : {}),
		...(remotePlanBareRepoDir ? { remotePlanBareRepoDir } : {}),
		useTrackerLease: rec.useTrackerLease !== false,
		...(rec.released === true ? { released: true } : {})
	};
}

function parseHostsEnv(raw: string, localHubNode?: string): TestHostEntry[] {
	const trimmed = raw.trim();
	if (!trimmed) return [];
	if (trimmed.startsWith('[')) {
		try {
			const parsed: unknown = JSON.parse(trimmed);
			if (!Array.isArray(parsed)) return [];
			return parsed
				.map((item) => normalizeTestHostEntry(item, localHubNode))
				.filter((e): e is TestHostEntry => Boolean(e));
		} catch {
			return [];
		}
	}
	return trimmed
		.split(',')
		.map((part) => {
			const [hostPart, placesPart] = part.trim().split(':');
			const places = placesPart !== undefined ? Number(placesPart) : undefined;
			return normalizeTestHostEntry({ host: hostPart, places }, localHubNode);
		})
		.filter((e): e is TestHostEntry => Boolean(e));
}

function readDiskHostEntries(localHubNode?: string): TestHostEntry[] {
	const configDir = join(homedir(), '.config', 'harness');
	for (const file of ['ui-test-hosts.json', 'ui-render-host.json']) {
		const doc = readPlainJson(join(configDir, file));
		if (!doc || !Array.isArray(doc.hosts)) continue;
		const parsed = doc.hosts
			.map((item) => normalizeTestHostEntry(item, localHubNode))
			.filter((e): e is TestHostEntry => Boolean(e));
		if (parsed.length) return parsed;
	}
	return [];
}

function dedupeHosts(entries: TestHostEntry[]): TestHostEntry[] {
	const seen = new Set<string>();
	const out: TestHostEntry[] = [];
	for (const entry of entries) {
		if (seen.has(entry.host)) continue;
		seen.add(entry.host);
		out.push(entry);
	}
	return out;
}

export function resolveTestHostPoolStateDir(
	env: Record<string, string | undefined> = process.env
): string {
	const fromEnv = env['HARNESS_TEST_HOST_POOL_DIR']?.trim();
	return fromEnv || join(homedir(), '.local', 'state', 'harness', 'test-host-pool');
}

/**
 * Resolve configured remote test hosts with per-host place caps.
 * Order: explicit list -> HARNESS_TEST_HOSTS env -> ui-test-hosts.json / ui-render-host.json ->
 * single-host fallback via resolveUiPartTransportHost().
 */
export function resolveTestHostPool(options: {
	hosts?: TestHostEntry[];
	capability?: TestHostCapability;
	excludeHosts?: ReadonlySet<string>;
	env?: Record<string, string | undefined>;
	hostDeps?: UiPartHostDeps;
} = {}): TestHostEntry[] {
	const env = options.env ?? process.env;
	const profile = readLocalTrackerProfile();
	const localHubNode =
		profile?.role && PRIMARY_ROLES.has(profile.role.toLowerCase()) ? profile.node : undefined;

	let entries: TestHostEntry[] = [];
	if (options.hosts?.length) {
		entries = options.hosts
			.map((e) => normalizeTestHostEntry(e, localHubNode))
			.filter((e): e is TestHostEntry => Boolean(e));
	} else if (env['HARNESS_TEST_HOSTS']?.trim()) {
		entries = parseHostsEnv(env['HARNESS_TEST_HOSTS'], localHubNode);
	} else {
		entries = readDiskHostEntries(localHubNode);
	}

	if (!entries.length) {
		const singleHost = resolveUiPartTransportHost(env, options.hostDeps);
		entries = [
			{
				host: singleHost,
				places: defaultPlaces(singleHost),
				capabilities: ['render', 'headless'],
				useTrackerLease: true
			}
		];
	}

	const nucReleased = env['HARNESS_ALLOW_NUC_TEST_HOST'] === '1';
	return dedupeHosts(entries).filter((entry) => {
		if (entry.places <= 0) return false;
		if (entry.host === 'dcnuc3' && !nucReleased && entry.released !== true) return false;
		if (options.excludeHosts?.has(entry.host)) return false;
		if (options.capability && !entry.capabilities.includes(options.capability)) return false;
		return true;
	});
}
