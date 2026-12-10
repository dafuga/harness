// @harness-uid u_sbz3zzk4fx
import { createServer } from 'node:net';

/** Playwright configs that start their own fixture server read their port from these names. */
export const browserTestPortNames = ['HARNESS_DESKTOP_TEST_PORT', 'HARNESS_HUB_TEST_PORT'] as const;

/** A loopback port the operating system handed out as free a moment ago. */
export function freeLoopbackPort(): Promise<number> {
	return new Promise((done, fail) => {
		const server = createServer();
		server.once('error', fail);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address() as { port: number };
			server.close(() => done(port));
		});
	});
}

/**
 * Gives a browser check its own fixture ports, so two checks on one host never race for the fixed
 * defaults (harness#1424). A port the caller already named is kept.
 */
export async function assignBrowserTestPorts(env: Record<string, string | undefined>) {
	for (const name of browserTestPortNames) {
		if (!env[name]) env[name] = String(await freeLoopbackPort());
	}
}
