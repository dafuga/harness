import { expect, test } from 'vitest';
import {
	buildReleasePayload,
	buildReleaseUrl,
	parseRecordArgs,
	recordPlatformRelease,
	tryRecordPlatformRelease
} from '../scripts/record-platform-release';

test('parses flags, refuses secrets on argv, and requires a real release field', () => {
	const opts = parseRecordArgs(
		['--platform', 'ios', '--build', 'Build 431, TestFlight', '--status', 'Live'],
		{ HARNESS_HUB_ORIGIN: 'https://hub.example' }
	);
	expect(opts.project).toBe('harness');
	expect(opts.platform).toBe('ios');
	expect(opts.hubOrigin).toBe('https://hub.example');
	expect(opts.tokenEnv).toBe('HARNESS_HUB_TOKEN');
	expect(() => parseRecordArgs(['--platform', 'ios', '--token', 'secret'])).toThrow(
		'Unsupported argument: --token'
	);
	expect(() => parseRecordArgs(['--platform', 'ios'])).toThrow();
});

test('builds deterministic idempotency keys without guessing missing versions', () => {
	const opts = parseRecordArgs([
		'--platform',
		'cli',
		'--build',
		'b86e1f5',
		'--recorded-at',
		'2026-12-20T18:00:00Z',
		'--status',
		'Live'
	]);
	const first = buildReleasePayload(opts);
	const second = buildReleasePayload(opts);
	expect(first).toEqual(second);
	expect('version' in first).toBe(false);
	expect(first.recordedAt).toBe('2026-12-20T18:00:00.000Z');
	expect(first.idempotencyKey).toMatch(/^rel-[a-f0-9]{32}$/);
});

test('rejects insecure non-loopback origins and URLs with paths or credentials', () => {
	expect(buildReleaseUrl('https://hub.example', 'harness', 'ios')).toBe(
		'https://hub.example/api/projects/harness/platforms/ios/release'
	);
	expect(buildReleaseUrl('http://127.0.0.1:5798', 'harness', 'cli')).toBe(
		'http://127.0.0.1:5798/api/projects/harness/platforms/cli/release'
	);
	expect(() => buildReleaseUrl('http://hub.example', 'harness', 'ios')).toThrow('https://');
	expect(() => buildReleaseUrl('https://user:pass@hub.example', 'harness', 'ios')).toThrow(
		'exact origin'
	);
	expect(() => buildReleaseUrl('https://hub.example/api', 'harness', 'ios')).toThrow(
		'exact origin'
	);
});

test('supports dry-run and posts bearer token from env with redirect manual and no Origin', async () => {
	const dryOpts = parseRecordArgs([
		'--platform',
		'macos',
		'--build',
		'a'.repeat(40),
		'--status',
		'Live',
		'--hub-origin',
		'https://hub.example',
		'--dry-run'
	]);
	let called = false;
	const dry = await recordPlatformRelease(dryOpts, {}, async () => {
		called = true;
		return new Response(null, { status: 201 });
	});
	expect(dry.dryRun).toBe(true);
	expect(called).toBe(false);

	const liveOpts = { ...dryOpts, dryRun: false };
	await expect(recordPlatformRelease(liveOpts, {})).rejects.toThrow('HARNESS_HUB_TOKEN');

	let captured: { url: string; init: RequestInit } | null = null;
	const res = await recordPlatformRelease(
		liveOpts,
		{ HARNESS_HUB_TOKEN: 'synthetic-test-token' },
		async (url, init) => {
			captured = { url: String(url), init: init ?? {} };
			return Response.json({ ok: true }, { status: 201 });
		}
	);
	expect(res.status).toBe(201);
	expect(captured!.url).toBe('https://hub.example/api/projects/harness/platforms/macos/release');
	expect(captured!.init.redirect).toBe('manual');
	const headers = new Headers(captured!.init.headers);
	expect(headers.get('authorization')).toBe('Bearer synthetic-test-token');
	expect(headers.has('origin')).toBe(false);

	await expect(
		recordPlatformRelease(
			liveOpts,
			{ HARNESS_HUB_TOKEN: 'synthetic-test-token' },
			async () => new Response(null, { status: 302, headers: { location: 'https://evil.example' } })
		)
	).rejects.toThrow('redirect');
});

test('tryRecordPlatformRelease skips missing env and returns failures without throwing', async () => {
	const opts = parseRecordArgs([
		'--platform',
		'worker',
		'--build',
		'relay, Version 12345678',
		'--status',
		'Live'
	]);
	const skipped = await tryRecordPlatformRelease(opts, {});
	expect(skipped).toMatchObject({ skipped: true });

	const drySkip = await tryRecordPlatformRelease({ ...opts, dryRun: true }, {});
	expect(drySkip).toMatchObject({ skipped: true });

	const failed = await tryRecordPlatformRelease(
		opts,
		{ HARNESS_HUB_ORIGIN: 'https://hub.example', HARNESS_HUB_TOKEN: 'synthetic-test-token' },
		async () => new Response(null, { status: 503 })
	);
	expect(failed).toEqual({
		skipped: false,
		ok: false,
		error: 'Hub rejected release record (503).'
	});

	const recorded = await tryRecordPlatformRelease(
		opts,
		{ HARNESS_HUB_ORIGIN: 'https://hub.example', HARNESS_HUB_TOKEN: 'synthetic-test-token' },
		async () => Response.json({ ok: true }, { status: 201 })
	);
	expect(recorded).toMatchObject({ skipped: false, ok: true, result: { status: 201 } });
});
