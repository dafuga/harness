import { expect, test } from 'vitest';
import { HARNESS_CLI_PACKAGE, parseCliArgs, runCliRelease } from '../scripts/record-cli-release';

const NOW_ISO = '2026-12-20T22:00:00.000Z';

test('parses npm publish env vars and refuses secrets on argv or bad versions', () => {
	const opts = parseCliArgs([], {
		HARNESS_HUB_ORIGIN: 'https://hub.example',
		npm_package_name: HARNESS_CLI_PACKAGE,
		npm_package_version: '0.1.5',
		npm_config_dry_run: 'true'
	});
	expect(opts).toMatchObject({
		project: 'harness',
		packageName: HARNESS_CLI_PACKAGE,
		version: '0.1.5',
		status: 'Live',
		hubOrigin: 'https://hub.example',
		tokenEnv: 'HARNESS_HUB_TOKEN',
		dryRun: true
	});
	expect(() => parseCliArgs(['--token', 'secret'])).toThrow('Unsupported argument: --token');
	expect(() => parseCliArgs(['--version', 'not-semver'])).toThrow();
});

test('refuses to label another package (such as Tracker) as the Harness CLI', async () => {
	await expect(
		runCliRelease(parseCliArgs(['--package-name', '@dafuga01/tracker', '--version', '1.0.0']), {
			env: { HARNESS_HUB_ORIGIN: 'https://hub.example', HARNESS_HUB_TOKEN: 'synthetic-token' },
			nowIso: NOW_ISO,
			readCommit: () => 'b86e1f5'
		})
	).rejects.toThrow('Refusing to record non-CLI package');
});

test('respects npm_config_dry_run without sending any HTTP request', async () => {
	let fetched = false;
	const env = {
		HARNESS_HUB_ORIGIN: 'https://hub.example',
		HARNESS_HUB_TOKEN: 'synthetic-token',
		npm_package_name: HARNESS_CLI_PACKAGE,
		npm_package_version: '0.1.5',
		npm_config_dry_run: 'true'
	};
	const outcome = await runCliRelease(parseCliArgs([], env), {
		env,
		nowIso: NOW_ISO,
		readCommit: () => 'b86e1f5',
		fetcher: async () => {
			fetched = true;
			return new Response(null, { status: 201 });
		}
	});
	expect(fetched).toBe(false);
	expect(outcome.dryRun).toBe(true);
	expect(outcome.record).toMatchObject({ skipped: false, ok: true, result: { dryRun: true } });
});

test('records published CLI version and commit, skips when Hub env unset, and warns non-fatally', async () => {
	let captured: { url: string; body: Record<string, unknown>; auth: string | null } | null = null;
	const liveEnv = {
		HARNESS_HUB_ORIGIN: 'https://hub.example',
		HARNESS_HUB_TOKEN: 'synthetic-token',
		npm_package_name: HARNESS_CLI_PACKAGE,
		npm_package_version: '0.1.6'
	};
	const recorded = await runCliRelease(parseCliArgs([], liveEnv), {
		env: liveEnv,
		nowIso: NOW_ISO,
		readCommit: () => 'b86e1f5',
		fetcher: async (url, init) => {
			captured = {
				url: String(url),
				body: JSON.parse(String(init?.body)) as Record<string, unknown>,
				auth: new Headers(init?.headers).get('authorization')
			};
			return Response.json({ ok: true }, { status: 201 });
		}
	});
	expect(recorded.record).toMatchObject({ skipped: false, ok: true, result: { status: 201 } });
	expect(captured!.url).toBe('https://hub.example/api/projects/harness/platforms/cli/release');
	expect(captured!.auth).toBe('Bearer synthetic-token');
	expect(captured!.body).toMatchObject({
		version: '0.1.6',
		build: 'Commit b86e1f5',
		recordedAt: NOW_ISO,
		status: 'Live'
	});

	const skipped = await runCliRelease(parseCliArgs([], {}), {
		env: {},
		nowIso: NOW_ISO,
		readManifest: async () => ({ name: HARNESS_CLI_PACKAGE, version: '0.1.6' }),
		readCommit: () => undefined
	});
	expect(skipped.build).toBeNull();
	expect(skipped.record).toMatchObject({ skipped: true });

	const failed = await runCliRelease(parseCliArgs([], liveEnv), {
		env: liveEnv,
		nowIso: NOW_ISO,
		readCommit: () => undefined,
		fetcher: async () => new Response(null, { status: 502 })
	});
	expect(failed.record).toEqual({
		skipped: false,
		ok: false,
		error: 'Hub rejected release record (502).'
	});
});
