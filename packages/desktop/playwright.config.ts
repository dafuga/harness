import { execFileSync } from 'node:child_process';
import { defineConfig } from '@playwright/test';

const verifying = process.env.HARNESS_VERIFY === '1';

/** A loopback port that was free a moment ago, found synchronously for Playwright config loading. */
function freePort(): number {
	const script =
		"const s=require('node:net').createServer();" +
		"s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()});";
	return Number(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }).trim());
}

/**
 * Each run owns an isolated preview on its own free loopback port, outside the app-managed preview
 * slot, and never takes a server that is already there. HARNESS_DESKTOP_TEST_PORT pins a specific
 * port; unnamed runs record their chosen port in the environment for workers and webServer children.
 */
function previewPort(): number {
	if (process.env.HARNESS_DESKTOP_TEST_PORT === undefined) {
		const port = freePort();
		process.env.HARNESS_DESKTOP_TEST_PORT = String(port);
		return port;
	}
	const named = process.env.HARNESS_DESKTOP_TEST_PORT;
	const port = /^\d+$/.test(named) ? Number(named) : NaN;
	if (port >= 1024 && port <= 65535) return port;
	throw new Error(`HARNESS_DESKTOP_TEST_PORT must be a port from 1024 to 65535, not "${named}".`);
}
const port = previewPort();
const url = `http://127.0.0.1:${port}`;
// The Electron acceptances launch the built app themselves; only `test:native` names their project.
const native =
	/[\\/](native-desktop|game-native|mac-tracker-(?:inbox|realtime)|project-overview-(?:electron|publisher))\.spec\.ts$/;

export default defineConfig({
	testDir: 'tests/e2e',
	workers: 1,
	webServer: {
		command: verifying
			? 'bun tests/e2e/desktop-static-server.ts'
			: `bun run sync:shared && bun x vite dev --host 127.0.0.1 --port ${port} --strictPort`,
		url,
		reuseExistingServer: false
	},
	use: {
		baseURL: url,
		viewport: { width: 1440, height: 900 }
	},
	projects: [
		{ name: 'chromium', testIgnore: native, use: { browserName: 'chromium', headless: true } },
		{ name: 'native', testMatch: native }
	]
});
