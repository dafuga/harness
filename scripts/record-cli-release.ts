import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { recorderOptionsSchema, tryRecordPlatformRelease } from './record-platform-release';
import type {
	CliReleaseDeps,
	CliReleaseOptions,
	CliReleaseOutcome
} from './record-cli-release.types';

export type {
	CliReleaseDeps,
	CliReleaseOptions,
	CliReleaseOutcome
} from './record-cli-release.types';

export const HARNESS_CLI_PACKAGE = '@dafuga01/harness';

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const COMMIT_RE = /^[a-f0-9]{7,40}$/i;
const TOKEN_ENV_RE = /^[A-Z][A-Z0-9_]{0,127}$/;

const text = (min = 1, max = 128) => z.string().trim().min(min).max(max);

export const cliReleaseOptionsSchema = z.strictObject({
	project: text(1, 128).default('harness'),
	packageName: text(1, 128).optional(),
	version: z.string().trim().regex(SEMVER_RE, 'Invalid semver version.').optional(),
	commit: z.string().trim().regex(COMMIT_RE, 'Invalid git commit SHA.').optional(),
	status: text(1, 64).default('Live'),
	recordedAt: text(1, 64)
		.refine((value) => Number.isFinite(Date.parse(value)), 'Invalid ISO timestamp.')
		.optional(),
	hubOrigin: text(1, 512).optional(),
	tokenEnv: z
		.string()
		.regex(TOKEN_ENV_RE, 'Invalid token env var name.')
		.default('HARNESS_HUB_TOKEN'),
	dryRun: z.boolean().default(false)
});

const VALUE_FLAGS: Readonly<Record<string, keyof CliReleaseOptions>> = {
	'--project': 'project',
	'--package-name': 'packageName',
	'--version': 'version',
	'--commit': 'commit',
	'--status': 'status',
	'--recorded-at': 'recordedAt',
	'--hub-origin': 'hubOrigin',
	'--token-env': 'tokenEnv'
};

/** Parses CLI flags for recording a published @dafuga01/harness CLI release without secrets on argv. */
export function parseCliArgs(
	argv: readonly string[],
	env: Record<string, string | undefined> = process.env
): CliReleaseOptions {
	const raw: Record<string, unknown> = {};
	if (env.HARNESS_RELEASE_PROJECT) raw.project = env.HARNESS_RELEASE_PROJECT;
	if (env.HARNESS_HUB_ORIGIN) raw.hubOrigin = env.HARNESS_HUB_ORIGIN;
	if (env.npm_package_name) raw.packageName = env.npm_package_name;
	if (env.npm_package_version) raw.version = env.npm_package_version;
	if (env.npm_config_dry_run === 'true') raw.dryRun = true;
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
	return cliReleaseOptionsSchema.parse(raw);
}

async function defaultReadManifest(repoRoot: string): Promise<{ name?: string; version?: string }> {
	const raw = JSON.parse(await readFile(resolve(repoRoot, 'package.json'), 'utf8')) as {
		name?: unknown;
		version?: unknown;
	};
	return {
		name: typeof raw.name === 'string' ? raw.name : undefined,
		version: typeof raw.version === 'string' ? raw.version : undefined
	};
}

function defaultReadCommit(repoRoot: string): string | undefined {
	const result = spawnSync('git', ['rev-parse', '--short=7', 'HEAD'], {
		cwd: repoRoot,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	});
	const value = result.status === 0 ? result.stdout?.trim() : '';
	return value && COMMIT_RE.test(value) ? value.toLowerCase() : undefined;
}

function formatCliBuild(
	commit: string | undefined,
	repoRoot: string,
	deps: CliReleaseDeps
): string | null {
	const resolved = commit ?? (deps.readCommit ?? defaultReadCommit)(repoRoot);
	return resolved ? `Commit ${resolved.slice(0, 7).toLowerCase()}` : null;
}

const firstDefined = (...values: (string | undefined)[]) =>
	values.map((value) => value?.trim()).find(Boolean) ?? '';

async function resolveCliIdentity(
	opts: CliReleaseOptions,
	repoRoot: string,
	deps: CliReleaseDeps,
	env: Record<string, string | undefined>
) {
	const nameHint = firstDefined(opts.packageName, env.npm_package_name);
	const versionHint = firstDefined(opts.version, env.npm_package_version);
	const manifest =
		nameHint && versionHint ? {} : await (deps.readManifest ?? defaultReadManifest)(repoRoot);
	const packageName = nameHint || firstDefined(manifest.name);
	if (packageName !== HARNESS_CLI_PACKAGE) {
		throw new Error(`Refusing to record non-CLI package "${packageName}" as Harness CLI.`);
	}
	const version = versionHint || firstDefined(manifest.version);
	if (!SEMVER_RE.test(version)) {
		throw new Error('Missing or invalid Harness CLI version; release was not recorded.');
	}
	return { packageName, version, build: formatCliBuild(opts.commit, repoRoot, deps) };
}

/** Records a real @dafuga01/harness CLI publish (intended for npm/bun postpublish). */
export async function runCliRelease(
	opts: CliReleaseOptions,
	deps: CliReleaseDeps = {}
): Promise<CliReleaseOutcome> {
	const env = deps.env ?? process.env;
	const repoRoot = deps.repoRoot ?? resolve(import.meta.dirname, '..');
	const { packageName, version, build } = await resolveCliIdentity(opts, repoRoot, deps, env);
	const dryRun = opts.dryRun || env.npm_config_dry_run === 'true';
	const recordOpts = recorderOptionsSchema.parse({
		project: opts.project,
		platform: 'cli',
		version,
		...(build ? { build } : {}),
		recordedAt: opts.recordedAt ?? deps.nowIso ?? new Date().toISOString(),
		status: opts.status,
		...(opts.hubOrigin ? { hubOrigin: opts.hubOrigin } : {}),
		tokenEnv: opts.tokenEnv,
		dryRun
	});
	const record = await tryRecordPlatformRelease(recordOpts, env, deps.fetcher);
	return { packageName, version, build, dryRun, record };
}

async function main(): Promise<void> {
	const opts = parseCliArgs(process.argv.slice(2));
	const outcome = await runCliRelease(opts);
	if (!outcome.record.skipped && !outcome.record.ok) {
		console.error('WARNING: could not record cli release to Hub.');
	}
	console.log(JSON.stringify(outcome, null, 2));
}

if (import.meta.main) {
	void main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'CLI release recording failed.');
		process.exitCode = 1;
	});
}
