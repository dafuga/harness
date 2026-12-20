import { createHash } from 'node:crypto';
import { z } from 'zod';
import type {
	RecorderOptions,
	ReleasePayload,
	TryRecordResult
} from './record-platform-release.types';

export type { RecorderOptions, ReleasePayload, TryRecordResult };

const PLATFORM_IDS = ['ios', 'macos', 'web', 'worker', 'cli', 'android'] as const;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const TOKEN_ENV_RE = /^[A-Z][A-Z0-9_]{0,127}$/;

const text = (min = 1, max = 128) => z.string().trim().min(min).max(max);

export const recorderOptionsSchema = z
	.strictObject({
		project: text(1, 128).default('harness'),
		platform: z.enum(PLATFORM_IDS),
		version: text(1, 64).nullable().optional(),
		build: text(1, 128).nullable().optional(),
		recordedAt: text(1, 64)
			.refine((value) => Number.isFinite(Date.parse(value)), 'Invalid ISO timestamp.')
			.optional(),
		status: text(1, 64).nullable().optional(),
		appStoreUnavailable: z.boolean().optional(),
		idempotencyKey: text(8, 128).optional(),
		hubOrigin: text(1, 512).optional(),
		tokenEnv: z
			.string()
			.regex(TOKEN_ENV_RE, 'Invalid token env var name.')
			.default('HARNESS_HUB_TOKEN'),
		dryRun: z.boolean().default(false)
	})
	.refine(
		(data) =>
			Boolean(data.version || data.build || data.status || data.appStoreUnavailable === true),
		'Provide at least one of --version, --build, --status or --app-store-unavailable.'
	);

const VALUE_FLAGS: Readonly<Record<string, keyof RecorderOptions>> = {
	'--project': 'project',
	'--platform': 'platform',
	'--version': 'version',
	'--build': 'build',
	'--recorded-at': 'recordedAt',
	'--status': 'status',
	'--idempotency-key': 'idempotencyKey',
	'--hub-origin': 'hubOrigin',
	'--token-env': 'tokenEnv'
};

/** Parses CLI flags for recording a real platform release without accepting secrets on argv. */
export function parseRecordArgs(
	argv: readonly string[],
	env: Record<string, string | undefined> = process.env
): RecorderOptions {
	const raw: Record<string, unknown> = {};
	if (env.HARNESS_RELEASE_PROJECT) raw.project = env.HARNESS_RELEASE_PROJECT;
	if (env.HARNESS_HUB_ORIGIN) raw.hubOrigin = env.HARNESS_HUB_ORIGIN;
	for (let i = 0; i < argv.length; i += 1) {
		const flag = argv[i];
		if (flag === '--app-store-unavailable') {
			raw.appStoreUnavailable = true;
			continue;
		}
		if (flag === '--dry-run') {
			raw.dryRun = true;
			continue;
		}
		const field = VALUE_FLAGS[flag];
		if (!field) throw new Error(`Unsupported argument: ${flag}`);
		const value = argv[++i];
		if (value === undefined) throw new Error(`Missing value for ${flag}`);
		raw[field] = value;
	}
	return recorderOptionsSchema.parse(raw);
}

/** Computes a deterministic idempotency key so retrying the same release record never duplicates. */
export function deriveReleaseIdempotencyKey(
	opts: Pick<
		RecorderOptions,
		'project' | 'platform' | 'version' | 'build' | 'status' | 'appStoreUnavailable'
	>,
	recordedAt: string
): string {
	const source = JSON.stringify([
		opts.project,
		opts.platform,
		opts.version ?? null,
		opts.build ?? null,
		recordedAt,
		opts.status ?? null,
		Boolean(opts.appStoreUnavailable)
	]);
	return `rel-${createHash('sha256').update(source).digest('hex').slice(0, 32)}`;
}

/** Builds the strict request payload without guessing missing versions. */
export function buildReleasePayload(
	opts: RecorderOptions,
	nowIso = new Date().toISOString()
): ReleasePayload {
	const recordedAt = new Date(Date.parse(opts.recordedAt ?? nowIso)).toISOString();
	const idempotencyKey = opts.idempotencyKey ?? deriveReleaseIdempotencyKey(opts, recordedAt);
	return {
		...(opts.version !== undefined ? { version: opts.version } : {}),
		...(opts.build !== undefined ? { build: opts.build } : {}),
		recordedAt,
		...(opts.status !== undefined ? { status: opts.status } : {}),
		...(opts.appStoreUnavailable !== undefined
			? { appStoreUnavailable: opts.appStoreUnavailable }
			: {}),
		idempotencyKey
	};
}

/** Validates the target Hub origin (HTTPS or loopback HTTP only) and builds the release URL. */
export function buildReleaseUrl(hubOrigin: string, project: string, platform: string): string {
	const parsed = new URL(hubOrigin);
	const loopback = parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname);
	if (parsed.protocol !== 'https:' && !loopback) {
		throw new Error('Hub origin must use https:// (or loopback http:// for local tests).');
	}
	if (
		parsed.username ||
		parsed.password ||
		parsed.pathname !== '/' ||
		parsed.search ||
		parsed.hash
	) {
		throw new Error('Hub origin must be an exact origin URL with no path, query or credentials.');
	}
	return `${parsed.origin}/api/projects/${encodeURIComponent(project)}/platforms/${encodeURIComponent(platform)}/release`;
}

/** Sends a platform release record to Hub using a bearer token read from env (never argv). */
export async function recordPlatformRelease(
	opts: RecorderOptions,
	env: Record<string, string | undefined> = process.env,
	fetcher: (
		input: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1]
	) => ReturnType<typeof fetch> = fetch
): Promise<{ url: string; payload: ReleasePayload; status: number; dryRun: boolean }> {
	const payload = buildReleasePayload(opts);
	const origin = opts.hubOrigin?.trim() || env.HARNESS_HUB_ORIGIN?.trim();
	if (!origin) throw new Error('Set --hub-origin or HARNESS_HUB_ORIGIN.');
	const url = buildReleaseUrl(origin, opts.project, opts.platform);
	if (opts.dryRun) return { url, payload, status: 0, dryRun: true };
	const token = env[opts.tokenEnv]?.trim();
	if (!token) throw new Error(`Missing bearer token in environment variable ${opts.tokenEnv}.`);
	const response = await fetcher(url, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			authorization: `Bearer ${token}`,
			'content-type': 'application/json'
		},
		body: JSON.stringify(payload)
	});
	if (response.status >= 300 && response.status < 400) {
		throw new Error(`Hub redirected the release POST (${response.status}); refusing redirect.`);
	}
	if (!response.ok) {
		throw new Error(`Hub rejected release record (${response.status}).`);
	}
	return { url, payload, status: response.status, dryRun: false };
}

/** Records a release when Hub env is set, returning skip or failure without throwing. */
export async function tryRecordPlatformRelease(
	opts: RecorderOptions,
	env: Record<string, string | undefined> = process.env,
	fetcher?: Parameters<typeof recordPlatformRelease>[2]
): Promise<TryRecordResult> {
	const origin = opts.hubOrigin?.trim() || env.HARNESS_HUB_ORIGIN?.trim();
	const missingToken = !opts.dryRun && !env[opts.tokenEnv]?.trim();
	if (!origin || missingToken) {
		return { skipped: true, reason: `HARNESS_HUB_ORIGIN or ${opts.tokenEnv} is not set.` };
	}
	try {
		return { skipped: false, ok: true, result: await recordPlatformRelease(opts, env, fetcher) };
	} catch (error) {
		const fallback = 'Failed to record platform release.';
		return { skipped: false, ok: false, error: error instanceof Error ? error.message : fallback };
	}
}

async function main(): Promise<void> {
	const opts = parseRecordArgs(process.argv.slice(2));
	const result = await recordPlatformRelease(opts);
	console.log(JSON.stringify(result, null, 2));
}

if (import.meta.main) {
	void main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Failed to record platform release.');
		process.exitCode = 1;
	});
}
