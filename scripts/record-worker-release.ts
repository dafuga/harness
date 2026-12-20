import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
	recorderOptionsSchema,
	tryRecordPlatformRelease,
	type TryRecordResult
} from './record-platform-release';
import type {
	WorkerCommandResult,
	WorkerReleaseDeps,
	WorkerReleaseOptions,
	WorkerReleaseOutcome,
	WorkerTarget
} from './record-worker-release.types';

export type {
	WorkerCommandResult,
	WorkerReleaseDeps,
	WorkerReleaseOptions,
	WorkerReleaseOutcome,
	WorkerTarget
} from './record-worker-release.types';

export const WORKER_TARGETS: Readonly<Record<WorkerTarget, string>> = {
	relay: 'packages/relay',
	'tracker-hub': 'packages/tracker-hub'
};

const ENV_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const VERSION_ID_RE =
	/\b(?:Current\s+)?Version ID:\s*([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\b/i;
const COMMIT_RE = /^[a-f0-9]{7,40}$/i;
const TOKEN_ENV_RE = /^[A-Z][A-Z0-9_]{0,127}$/;

const text = (min = 1, max = 128) => z.string().trim().min(min).max(max);

export const workerReleaseOptionsSchema = z.strictObject({
	worker: z.enum(['relay', 'tracker-hub']),
	env: z.string().trim().regex(ENV_NAME_RE, 'Invalid wrangler environment name.').optional(),
	version: text(1, 64).optional(),
	versionId: z.string().trim().regex(UUID_RE, 'Invalid Workers Version ID UUID.').optional(),
	commit: z.string().trim().regex(COMMIT_RE, 'Invalid git commit SHA.').optional(),
	status: text(1, 64).default('Live'),
	recordedAt: text(1, 64)
		.refine((value) => Number.isFinite(Date.parse(value)), 'Invalid ISO timestamp.')
		.optional(),
	project: text(1, 128).default('harness'),
	hubOrigin: text(1, 512).optional(),
	tokenEnv: z
		.string()
		.regex(TOKEN_ENV_RE, 'Invalid token env var name.')
		.default('HARNESS_HUB_TOKEN'),
	dryRun: z.boolean().default(false)
});

const VALUE_FLAGS: Readonly<Record<string, keyof WorkerReleaseOptions>> = {
	'--worker': 'worker',
	'--env': 'env',
	'--version': 'version',
	'--version-id': 'versionId',
	'--commit': 'commit',
	'--status': 'status',
	'--recorded-at': 'recordedAt',
	'--project': 'project',
	'--hub-origin': 'hubOrigin',
	'--token-env': 'tokenEnv'
};

/** Parses CLI flags for deploying/recording a Harness Cloudflare Worker without accepting secrets on argv. */
export function parseWorkerArgs(
	argv: readonly string[],
	env: Record<string, string | undefined> = process.env
): WorkerReleaseOptions {
	const raw: Record<string, unknown> = {};
	if (env.HARNESS_RELEASE_PROJECT) raw.project = env.HARNESS_RELEASE_PROJECT;
	if (env.HARNESS_HUB_ORIGIN) raw.hubOrigin = env.HARNESS_HUB_ORIGIN;
	for (let i = 0; i < argv.length; i += 1) {
		const flag = argv[i];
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
	return workerReleaseOptionsSchema.parse(raw);
}

/** Extracts the Workers Version ID UUID printed by wrangler deploy. */
export function parseWranglerVersionId(output: string): string | null {
	return output.match(VERSION_ID_RE)?.[1]?.toLowerCase() ?? null;
}

/** Formats the Worker build string from verified deploy identity without guessing versions. */
export function formatWorkerBuild(
	opts: Pick<WorkerReleaseOptions, 'worker' | 'env' | 'commit'>,
	versionId: string
): string {
	const envPart = opts.env ? ` (${opts.env})` : '';
	const commitPart = opts.commit ? `, Commit ${opts.commit.slice(0, 7).toLowerCase()}` : '';
	return `${opts.worker}${envPart}, Version ${versionId.slice(0, 8).toLowerCase()}${commitPart}`;
}

/** Builds the wrangler deploy argument list for a Harness Worker. */
export function buildWranglerArgs(opts: Pick<WorkerReleaseOptions, 'env'>): string[] {
	return ['x', '--no-install', 'wrangler', 'deploy', ...(opts.env ? ['--env', opts.env] : [])];
}

function defaultRun(
	args: readonly string[],
	cwd: string,
	env: Record<string, string | undefined>
): WorkerCommandResult {
	const result = spawnSync(process.execPath, [...args], {
		cwd,
		env: { ...env, WRANGLER_SEND_METRICS: 'false' },
		encoding: 'utf8',
		stdio: ['inherit', 'pipe', 'pipe']
	});
	if (result.stdout) process.stdout.write(result.stdout);
	if (result.stderr) process.stderr.write(result.stderr);
	return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function buildRecordOptions(opts: WorkerReleaseOptions, versionId: string, nowIso: string) {
	return recorderOptionsSchema.parse({
		project: opts.project,
		platform: 'worker',
		...(opts.version ? { version: opts.version } : {}),
		build: formatWorkerBuild(opts, versionId),
		recordedAt: opts.recordedAt ?? nowIso,
		status: opts.status,
		...(opts.hubOrigin ? { hubOrigin: opts.hubOrigin } : {}),
		tokenEnv: opts.tokenEnv,
		dryRun: opts.dryRun
	});
}

function deployAndReadVersionId(
	opts: WorkerReleaseOptions,
	args: readonly string[],
	cwd: string,
	deps: Pick<WorkerReleaseDeps, 'env' | 'run'>
): string {
	if (opts.versionId) return opts.versionId.toLowerCase();
	const result = (deps.run ?? defaultRun)(args, cwd, deps.env ?? process.env);
	if (result.status !== 0) {
		throw new Error(
			`wrangler deploy failed (${result.status ?? 'signal'}); release was not recorded.`
		);
	}
	const versionId = parseWranglerVersionId(`${result.stdout}\n${result.stderr}`);
	if (!versionId) {
		throw new Error('wrangler deploy returned no Workers Version ID; release was not recorded.');
	}
	return versionId;
}

/** Deploys a Harness Worker (or accepts --version-id) and records the real release to Hub. */
export async function runWorkerRelease(
	opts: WorkerReleaseOptions,
	deps: WorkerReleaseDeps = {}
): Promise<WorkerReleaseOutcome> {
	const env = deps.env ?? process.env;
	const repoRoot = deps.repoRoot ?? resolve(import.meta.dirname, '..');
	const cwd = resolve(repoRoot, WORKER_TARGETS[opts.worker]);
	const args = buildWranglerArgs(opts);
	const nowIso = deps.nowIso ?? new Date().toISOString();
	const versionId = opts.dryRun
		? (opts.versionId?.toLowerCase() ?? null)
		: deployAndReadVersionId(opts, args, cwd, deps);
	const record: TryRecordResult = versionId
		? await tryRecordPlatformRelease(buildRecordOptions(opts, versionId, nowIso), env, deps.fetcher)
		: {
				skipped: true,
				reason: 'Dry run did not deploy; pass --version-id to preview Hub payload.'
			};
	return {
		worker: opts.worker,
		env: opts.env,
		cwd,
		command: ['bun', ...args],
		versionId,
		dryRun: opts.dryRun,
		record
	};
}

async function main(): Promise<void> {
	const opts = parseWorkerArgs(process.argv.slice(2));
	const outcome = await runWorkerRelease(opts);
	if (!outcome.record.skipped && !outcome.record.ok) {
		console.error('WARNING: could not record worker release to Hub.');
	}
	console.log(JSON.stringify(outcome, null, 2));
}

if (import.meta.main) {
	void main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Worker release failed.');
		process.exitCode = 1;
	});
}
