import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR = process.env.TEST_UNITS_SHOTS_DIR ?? 'test-results/hub-test-units';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;
const STATES = ['default', 'empty', 'loading', 'error'] as const;

const ENTRY_ID = '/@test-units-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test Units Preview</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'test-units-entry',
		resolveId(id) {
			return id === ENTRY_ID ? `\0${ENTRY_ID}` : null;
		},
		load(id) {
			if (id !== `\0${ENTRY_ID}`) return null;
			return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/TestStatusRunPreview.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
const root = document.getElementById('app');
root.className = 'home-scheme';
document.body.style.cssText = 'margin:0;padding:16px;font-family:var(--hx-font-sans,system-ui,-apple-system,sans-serif);background:var(--hx-color-bg,#121210);color:var(--hx-color-text,#f2f0ea)';
mount(Preview, { target: root });`;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (!req.url || (req.url !== '/' && !req.url.startsWith('/__test_units__'))) return next();
				const transformed = await server.transformIndexHtml(req.url, HTML);
				res.statusCode = 200;
				res.setHeader('Content-Type', 'text/html');
				res.end(transformed);
			});
		}
	};
}

let server: ViteDevServer | undefined;
let baseUrl = '';

test.beforeAll(async () => {
	mkdirSync(ARTIFACT_DIR, { recursive: true });
	server = await createServer({
		configFile: false,
		root: resolve('.'),
		resolve: {
			alias: {
				$reports: resolve('src'),
				'$app/environment': resolve('tests/e2e/support/shell/hubEnvironment.ts')
			}
		},
		plugins: [
			pinnedDeps(),
			previewPlugin(),
			svelte({ preprocess: [atomicComponents(), vitePreprocess()] })
		],
		server: { host: '127.0.0.1', port: 0, strictPort: false },
		appType: 'custom'
	});
	await server.listen();
	const addr = server.httpServer?.address();
	if (!addr || typeof addr === 'string') throw new Error('Vite preview server failed to bind.');
	baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.afterAll(async () => {
	await server?.close();
});

async function assertNoOverflow(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(1);
}

for (const viewport of VIEWPORTS) {
	for (const state of STATES) {
		test(`TestStatusBadge and TestRunList render ${state} at ${viewport.id}`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (err) => errors.push(err.message));
			page.on('console', (msg) => {
				if (msg.type() === 'error') errors.push(msg.text());
			});
			await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await page.goto(`${baseUrl}/__test_units__?state=${state}`, { waitUntil: 'networkidle' });

			const badge = page.locator('[data-part="TestStatusBadge"]');
			const list = page.locator('[data-part="TestRunList"]');
			await expect(badge).toBeVisible();
			await expect(list).toBeVisible();

			if (state === 'default') {
				await expect(badge).toContainText('Tested, failing');
				await expect(badge).toContainText('76% like the prototype');
				await expect(list).toContainText('Run #4653');
				await expect(list).toContainText('You are here');
			} else if (state === 'empty') {
				await expect(badge).toContainText('No test runs recorded yet.');
				await expect(list).toContainText('No test runs recorded yet.');
			} else if (state === 'loading') {
				await expect(badge.locator('[data-kind="loading"]')).toBeVisible();
				await expect(list.locator('[data-kind="loading"]')).toBeVisible();
			} else {
				await expect(badge.locator('[data-kind="error"]')).toBeVisible();
				await expect(list.locator('[data-kind="error"]')).toBeVisible();
			}

			await assertNoOverflow(page);
			await badge.screenshot({
				path: join(ARTIFACT_DIR, `TestStatusBadge-${state}-${viewport.id}.png`)
			});
			await list.screenshot({
				path: join(ARTIFACT_DIR, `TestRunList-${state}-${viewport.id}.png`)
			});
			await page.screenshot({
				path: join(ARTIFACT_DIR, `stack-${state}-${viewport.id}.png`),
				fullPage: true
			});
			expect(errors).toEqual([]);
		});
	}
}
