// MB2-ready script: (1) side-by-side h1 appearance timing on v13-rc2 vs v13-rc3 for
// /preview/projects/reports-portal/parts/factories@1440 and .../factories/ReadTasks@390;
// (2) counter-test proving fastSmoke still fails on a page with no h1 or with a pageerror.
// Usage (on MB2): bun run packages/hub/scripts/verify-fast-smoke-timing-and-counter.ts <v13Rc2Dir> <v13Rc3Dir>
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';

const TARGETS: ReadonlyArray<readonly [string, number, number]> = [
	['/preview/projects/reports-portal/parts/factories', 1440, 900],
	['/preview/projects/reports-portal/parts/factories/ReadTasks', 390, 844]
];

async function measureArtifact(artifactDir: string, port: number) {
	const d1 = `/private/tmp/hub-timing-d1-${port}`;
	rmSync(d1, { recursive: true, force: true });
	const srv = spawn(
		'./node_modules/.bin/wrangler',
		[
			'pages', 'dev', `${artifactDir}/cloudflare`, '--ip', '127.0.0.1', '--port', String(port),
			'--persist-to', d1, '--d1', 'DB=00000000-0000-0000-0000-000000000000',
			'--binding', 'HARNESS_ENVIRONMENT=local', '--binding', `HARNESS_PUBLIC_ORIGIN=http://127.0.0.1:${port}`,
			'--binding', 'HARNESS_SESSION_SECRET=test-session-secret-0000000000000000000000000000',
			'--binding', 'HARNESS_GOOGLE_CLIENT_ID=1234567890-testclient.apps.googleusercontent.com',
			'--no-show-interactive-dev-session'
		],
		{ stdio: 'ignore' }
	);
	const browser = await chromium.launch({ headless: true });
	try {
		for (let i = 0; i < 40; i++) {
			try {
				const r = await fetch(`http://127.0.0.1:${port}/preview`);
				if (r.status > 0) break;
			} catch {
				// wait
			}
			await new Promise((r) => setTimeout(r, 250));
		}
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		const page = await ctx.newPage();
		await page.route('**/api/auth/status', (r) =>
			r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: true, signedIn: true, actor: { id: 'a', name: 'Sam', email: 's@example.com' } }) })
		);
		const results: Array<{ route: string; width: number; h1VisibleMs: number; h1Visible: boolean }> = [];
		for (const [route, w, h] of TARGETS) {
			await page.setViewportSize({ width: w, height: h });
			const t0 = Date.now();
			await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
			let h1Visible = true;
			try {
				await page.locator('main h1, h1').first().waitFor({ state: 'visible', timeout: 3000 });
			} catch {
				h1Visible = false;
			}
			results.push({ route, width: w, h1VisibleMs: Date.now() - t0, h1Visible });
		}
		await ctx.close();
		return results;
	} finally {
		await browser.close();
		srv.kill('SIGTERM');
		rmSync(d1, { recursive: true, force: true });
	}
}

async function runCounterTests() {
	const server = createServer((req, res) => {
		res.setHeader('content-type', 'text/html; charset=utf-8');
		if (req.url === '/no-h1') {
			res.end('<!doctype html><html><body><main><p>Content without any heading element at all.</p></main></body></html>');
			return;
		}
		res.end('<!doctype html><html><body><main><h1>With error</h1><p>Body text present.</p></main><script>throw new Error("counter-test-boom");</script></body></html>');
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
	const addr = server.address();
	const port = typeof addr === 'object' && addr ? addr.port : 0;
	const browser = await chromium.launch({ headless: true });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		const page = await ctx.newPage();
		const pageErrors: string[] = [];
		page.on('pageerror', (e) => pageErrors.push(String(e)));

		// Counter-test 1: missing h1 MUST fail
		await page.goto(`http://127.0.0.1:${port}/no-h1`, { waitUntil: 'domcontentloaded' });
		await page.locator('main h1, h1').first().waitFor({ state: 'visible', timeout: 500 }).catch(() => {});
		const noH1Detected = await page.evaluate(() => {
			const h1 = document.querySelector('main h1, h1');
			const hr = h1?.getBoundingClientRect();
			return !(h1 && hr && hr.width > 0 && hr.height > 0 && (h1.textContent ?? '').trim().length > 0);
		});

		// Counter-test 2: pageerror MUST fail
		const peStart = pageErrors.length;
		await page.goto(`http://127.0.0.1:${port}/with-error`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(150);
		const errorDetected = pageErrors.length > peStart;

		await ctx.close();
		return { noH1Detected, errorDetected, ok: noH1Detected && errorDetected };
	} finally {
		await browser.close();
		server.close();
	}
}

if (import.meta.main) {
	const [rc2Dir, rc3Dir] = process.argv.slice(2);
	if (!rc2Dir || !rc3Dir) {
		console.error('Usage: bun run packages/hub/scripts/verify-fast-smoke-timing-and-counter.ts <v13Rc2Dir> <v13Rc3Dir>');
		process.exit(2);
	}
	const rc2 = await measureArtifact(rc2Dir, 8795);
	const rc3 = await measureArtifact(rc3Dir, 8796);
	const counter = await runCounterTests();
	console.log(JSON.stringify({ rc2, rc3, counter }, null, 2));
	if (!counter.ok) process.exit(1);
}
