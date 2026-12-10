import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { invokeCheck } from '../scripts/shared-checks/checkInvocation';
import { assignBrowserTestPorts } from '../scripts/shared-checks/checkPorts';

const probe = 'printf "%s %s" "$HARNESS_DESKTOP_TEST_PORT" "$HARNESS_HUB_TEST_PORT"';

function runProbe(folder: string, browser: boolean, env: Record<string, string | undefined>) {
	return invokeCheck(
		{
			candidate: { repo: folder, base: 'a', commit: 'b', tree: 'c' },
			directory: folder,
			queue: { home: folder } as never,
			signal: new AbortController().signal,
			env: {},
			resources: {} as never,
			beforeStart: async () => {}
		},
		{ env, track: () => {} } as never,
		{ id: 'port-probe', command: ['/bin/sh', '-c', probe], browser },
		1
	);
}

function bindable(port: number): Promise<boolean> {
	return new Promise((done) => {
		const server = createServer();
		server.once('error', () => done(false));
		server.listen(port, '127.0.0.1', () => server.close(() => done(true)));
	});
}

describe('browser check fixture ports (harness#1424)', () => {
	test('two browser checks started together each get their own free ports', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'harness-check-ports-'));
		const env = { PATH: process.env.PATH };
		try {
			const [first, second] = await Promise.all([
				runProbe(folder, true, env),
				runProbe(folder, true, env)
			]);
			const ports = [first, second].flatMap((run) =>
				readFileSync(run.log.path, 'utf8').split(' ').map(Number)
			);
			expect(ports).toHaveLength(4);
			for (const port of ports) expect(port).toBeGreaterThanOrEqual(1024);
			expect(new Set(ports).size).toBe(4);
			for (const port of ports) expect(await bindable(port)).toBe(true);
			expect(env).toEqual({ PATH: process.env.PATH });

			const plain = await runProbe(folder, false, env);
			expect(readFileSync(plain.log.path, 'utf8')).toBe(' ');
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	});

	test('keeps a port the caller already named', async () => {
		const env: Record<string, string | undefined> = { HARNESS_HUB_TEST_PORT: '6123' };
		await assignBrowserTestPorts(env);
		expect(env.HARNESS_HUB_TEST_PORT).toBe('6123');
		expect(Number(env.HARNESS_DESKTOP_TEST_PORT)).toBeGreaterThanOrEqual(1024);
	});
});
