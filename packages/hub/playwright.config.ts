import { execFileSync } from 'node:child_process';
import { defineConfig } from '@playwright/test';

/** A loopback port that was free a moment ago, found without waiting on the event loop. */
function freePort(): number {
	const script =
		"const net=require('node:net');const s=net.createServer();" +
		"s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})";
	return Number(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }).trim());
}

/**
 * Every browser run starts its own preview on a free loopback port, apart from development, and
 * never takes a server that is already there. HARNESS_HUB_TEST_PORT names a specific port;
 * otherwise the first process chooses a free port and shares it through the environment.
 */
function previewPort(): number {
	const named = process.env.HARNESS_HUB_TEST_PORT;
	if (named === undefined) {
		const port = freePort();
		process.env.HARNESS_HUB_TEST_PORT = String(port);
		return port;
	}
	const port = /^\d+$/.test(named) ? Number(named) : NaN;
	if (port >= 1024 && port <= 65535) return port;
	throw new Error(`HARNESS_HUB_TEST_PORT must be a port from 1024 to 65535, not "${named}".`);
}
const port = previewPort();
const url = `http://127.0.0.1:${port}`;
const verifying = process.env.HARNESS_VERIFY === '1';
const downloads = verifying && process.env.HARNESS_HUB_TEST_MAC_DOWNLOAD === '1';
const persist = `.cache/playwright-hub-${port}`;
const archiveKey = 'releases/mac-arm64/1111111111111111111111111111111111111111/Harness.zip';
const fixtureBucket = 'harness-fixture-mac-downloads';
const wrangler = 'WRANGLER_SEND_METRICS=false bun x --no-install wrangler';
const worker =
	`${wrangler} pages dev .svelte-kit/cloudflare` +
	' --bundle --compatibility-date 2026-10-12 --compatibility-flag nodejs_compat' +
	` --ip 127.0.0.1 --port ${port} --persist-to ${persist}`;
const builtHub = downloads
	? `printf 'synthetic mac archive' | ${wrangler} r2 object put ${fixtureBucket}/${archiveKey}` +
		` --local --pipe --persist-to ${persist} && ${worker} --r2 DOWNLOADS=${fixtureBucket}` +
		` --binding HARNESS_MAC_DOWNLOAD_KEY=${archiveKey}`
	: worker;

export default defineConfig({
	testDir: 'tests/e2e',
	webServer: {
		command: verifying ? builtHub : `bun run dev --port ${port}`,
		url,
		timeout: verifying ? 180_000 : 60_000,
		reuseExistingServer: false
	},
	use: {
		baseURL: url
	}
});
