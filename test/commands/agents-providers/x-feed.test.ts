import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';

const cli = resolve(import.meta.dirname, '../../../src/cli/index.ts');

async function runCli(
	args: string[],
	env: Record<string, string | undefined> = {}
): Promise<{ code: number; stdout: string; stderr: string }> {
	try {
		const { stdout, stderr } = await promisify(execFile)('bun', [cli, ...args], {
			timeout: 30_000,
			env: { ...process.env, HARNESS_ANALYTICS_DISABLED: '1', ...env }
		});
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = error as { code?: number; stdout?: string; stderr?: string };
		return {
			code: failed.code ?? 1,
			stdout: failed.stdout ?? '',
			stderr: failed.stderr ?? ''
		};
	}
}

test('harness x feed --since 24h --json works across following, forYou, mentions, and all in mock mode', async () => {
	for (const source of ['following', 'forYou', 'mentions', 'all'] as const) {
		const res = await runCli(['x', 'feed', '--source', source, '--since', '24h', '--json'], {
			HARNESS_X_FEED_MOCK: '1',
			NODE_ENV: 'test'
		});
		expect(res.code).toBe(0);
		expect(res.stderr).toContain('MOCK');
		const payload = JSON.parse(res.stdout);
		expect(payload.mock).toBe(true);
		expect(payload.source).toBe(source);
		expect(Array.isArray(payload.posts)).toBe(true);
		if (source === 'mentions') {
			expect(payload.posts).toEqual([]);
		} else {
			expect(payload.posts.length).toBeGreaterThan(0);
			expect(payload.posts[0]).toMatchObject({
				id: expect.any(String),
				author: expect.any(String),
				name: expect.any(String),
				time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
				text: expect.any(String),
				link: expect.stringMatching(/^https:\/\/x\.com\//)
			});
		}
	}
});

test.each([
	['unavailable', 'unavailable'],
	['rate-limited', 'rate-limited'],
	['malformed', 'malformed'],
	['signed-out', 'signed-out'],
	['site-check', 'site-check']
] as const)(
	'harness x feed returns structured JSON error for %s fixture',
	async (mockCase, code) => {
		const res = await runCli(['x', 'feed', '--json'], {
			HARNESS_X_FEED_MOCK: '1',
			HARNESS_X_FEED_MOCK_CASE: mockCase,
			NODE_ENV: 'test'
		});
		expect(res.code).not.toBe(0);
		const payload = JSON.parse(res.stdout);
		expect(payload).toMatchObject({
			ok: false,
			mock: true,
			error: { code, message: expect.any(String) }
		});
	}
);

test('harness x feed refuses mock mode when NODE_ENV=production', async () => {
	const res = await runCli(['x', 'feed', '--json'], {
		HARNESS_X_FEED_MOCK: '1',
		NODE_ENV: 'production'
	});
	expect(res.code).not.toBe(0);
	const payload = JSON.parse(res.stdout);
	expect(payload).toMatchObject({
		ok: false,
		error: { code: 'mock-forbidden', message: 'X feed is unavailable.' }
	});
});

test('harness x feed supports --limit, human-readable MOCK output, --help, and disabled live mode', async () => {
	const limited = await runCli(['x', 'feed', '--source', 'all', '--limit', '1', '--json'], {
		HARNESS_X_FEED_MOCK: '1',
		NODE_ENV: 'test'
	});
	expect(limited.code).toBe(0);
	expect(JSON.parse(limited.stdout).posts).toHaveLength(1);

	const textOut = await runCli(['x', 'feed', '--source', 'following'], {
		HARNESS_X_FEED_MOCK: '1',
		NODE_ENV: 'test'
	});
	expect(textOut.code).toBe(0);
	expect(textOut.stdout).toContain('MOCK');
	expect(textOut.stdout).toContain('https://x.com/demo_publisher/status/1000001');

	const disabled = await runCli(['x', 'feed', '--json'], {
		HARNESS_X_FEED_MOCK: '0',
		NODE_ENV: 'test'
	});
	expect(disabled.code).not.toBe(0);
	expect(JSON.parse(disabled.stdout)).toMatchObject({
		ok: false,
		error: { code: 'unavailable', message: 'X feed is unavailable.' }
	});

	const help = await runCli(['x', '--help']);
	expect(help.code).toBe(0);
	expect(help.stdout).toContain('feed');
});
