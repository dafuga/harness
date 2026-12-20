import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
	buildWranglerArgs,
	formatWorkerBuild,
	parseWorkerArgs,
	parseWranglerVersionId,
	runWorkerRelease
} from '../scripts/record-worker-release';

const VERSION_ID = '12345678-9abc-4def-8123-456789abcdef';
const COMMIT = 'b86e1f501234567890abcdef1234567890abcdef';
const REPO_ROOT = resolve('/repo');
const NOW_ISO = '2026-12-20T22:00:00.000Z';

test('parses worker args, enforces allowlist, and refuses secrets on argv', () => {
	const opts = parseWorkerArgs(
		['--worker', 'tracker-hub', '--env', 'rehearsal', '--commit', COMMIT],
		{ HARNESS_HUB_ORIGIN: 'https://hub.example' }
	);
	expect(opts).toMatchObject({
		worker: 'tracker-hub',
		env: 'rehearsal',
		commit: COMMIT,
		project: 'harness',
		status: 'Live',
		hubOrigin: 'https://hub.example',
		tokenEnv: 'HARNESS_HUB_TOKEN',
		dryRun: false
	});
	expect(buildWranglerArgs(opts)).toEqual([
		'x',
		'--no-install',
		'wrangler',
		'deploy',
		'--env',
		'rehearsal'
	]);
	expect(formatWorkerBuild(opts, VERSION_ID)).toBe(
		'tracker-hub (rehearsal), Version 12345678, Commit b86e1f5'
	);
	expect(() => parseWorkerArgs(['--worker', 'other'])).toThrow();
	expect(() => parseWorkerArgs(['--worker', 'relay', '--token', 'secret'])).toThrow(
		'Unsupported argument: --token'
	);
	expect(() => parseWorkerArgs(['--worker', 'relay', '--env', 'bad env'])).toThrow();
	expect(() => parseWorkerArgs(['--worker', 'relay', '--version-id', 'not-a-uuid'])).toThrow();
});

test('extracts Workers Version ID UUID from wrangler deploy output', () => {
	const standard = `Uploaded harness-relay (1.20 sec)\nCurrent Version ID: ${VERSION_ID}\n`;
	const plain = `Version ID: ${VERSION_ID.toUpperCase()}`;
	expect(parseWranglerVersionId(standard)).toBe(VERSION_ID);
	expect(parseWranglerVersionId(plain)).toBe(VERSION_ID);
	expect(parseWranglerVersionId('Uploaded harness-relay with no id')).toBeNull();
});

test('dry-run never executes wrangler deploy or posts to Hub', async () => {
	let ran = false;
	let fetched = false;
	const outcome = await runWorkerRelease(parseWorkerArgs(['--worker', 'relay', '--dry-run']), {
		repoRoot: REPO_ROOT,
		env: { HARNESS_HUB_ORIGIN: 'https://hub.example' },
		nowIso: NOW_ISO,
		run: () => {
			ran = true;
			return { status: 0, stdout: `Current Version ID: ${VERSION_ID}`, stderr: '' };
		},
		fetcher: async () => {
			fetched = true;
			return new Response(null, { status: 201 });
		}
	});
	expect(ran).toBe(false);
	expect(fetched).toBe(false);
	expect(outcome.dryRun).toBe(true);
	expect(outcome.cwd).toBe(resolve(REPO_ROOT, 'packages/relay'));
	expect(outcome.record).toMatchObject({ skipped: true });
});

test('refuses to record when wrangler deploy fails or prints no Version ID', async () => {
	let fetched = false;
	const baseDeps = {
		repoRoot: REPO_ROOT,
		env: { HARNESS_HUB_ORIGIN: 'https://hub.example', HARNESS_HUB_TOKEN: 'synthetic-token' },
		nowIso: NOW_ISO,
		fetcher: async () => {
			fetched = true;
			return new Response(null, { status: 201 });
		}
	};
	await expect(
		runWorkerRelease(parseWorkerArgs(['--worker', 'relay']), {
			...baseDeps,
			run: () => ({ status: 1, stdout: '', stderr: 'deploy failed' })
		})
	).rejects.toThrow('wrangler deploy failed');
	await expect(
		runWorkerRelease(parseWorkerArgs(['--worker', 'relay']), {
			...baseDeps,
			run: () => ({ status: 0, stdout: 'deployed without version id', stderr: '' })
		})
	).rejects.toThrow('no Workers Version ID');
	expect(fetched).toBe(false);
});

test('records worker release without guessing version and skips cleanly when Hub env is unset', async () => {
	let captured: { url: string; body: Record<string, unknown>; auth: string | null } | null = null;
	const outcome = await runWorkerRelease(
		parseWorkerArgs(['--worker', 'relay', '--commit', COMMIT]),
		{
			repoRoot: REPO_ROOT,
			env: { HARNESS_HUB_ORIGIN: 'https://hub.example', HARNESS_HUB_TOKEN: 'synthetic-token' },
			nowIso: NOW_ISO,
			run: () => ({ status: 0, stdout: `Current Version ID: ${VERSION_ID}\n`, stderr: '' }),
			fetcher: async (url, init) => {
				captured = {
					url: String(url),
					body: JSON.parse(String(init?.body)) as Record<string, unknown>,
					auth: new Headers(init?.headers).get('authorization')
				};
				return Response.json({ ok: true }, { status: 201 });
			}
		}
	);
	expect(outcome.versionId).toBe(VERSION_ID);
	expect(outcome.record).toMatchObject({ skipped: false, ok: true, result: { status: 201 } });
	expect(captured!.url).toBe('https://hub.example/api/projects/harness/platforms/worker/release');
	expect(captured!.auth).toBe('Bearer synthetic-token');
	expect('version' in captured!.body).toBe(false);
	expect(captured!.body).toMatchObject({
		build: 'relay, Version 12345678, Commit b86e1f5',
		recordedAt: NOW_ISO,
		status: 'Live'
	});

	const skipped = await runWorkerRelease(
		parseWorkerArgs(['--worker', 'tracker-hub', '--version-id', VERSION_ID]),
		{ repoRoot: REPO_ROOT, env: {}, nowIso: NOW_ISO }
	);
	expect(skipped.versionId).toBe(VERSION_ID);
	expect(skipped.record).toMatchObject({ skipped: true });
});

test('returns non-fatal error when Hub rejects a worker release POST', async () => {
	const outcome = await runWorkerRelease(
		parseWorkerArgs(['--worker', 'tracker-hub', '--version-id', VERSION_ID]),
		{
			repoRoot: REPO_ROOT,
			env: { HARNESS_HUB_ORIGIN: 'https://hub.example', HARNESS_HUB_TOKEN: 'synthetic-token' },
			nowIso: NOW_ISO,
			fetcher: async () => new Response(null, { status: 500 })
		}
	);
	expect(outcome.record).toEqual({
		skipped: false,
		ok: false,
		error: 'Hub rejected release record (500).'
	});
});
