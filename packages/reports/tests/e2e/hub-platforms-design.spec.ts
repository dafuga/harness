import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR = process.env.PLATFORMS_DESIGN_SHOTS_DIR ?? 'test-results/platforms-design';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const ENTRY_ID = '/@platforms-design-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Platforms Design</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'platforms-design-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id === `\0${ENTRY_ID}`) {
				return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/PlatformsDesignPreview.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
const root = document.getElementById('app');
root.className = 'home-scheme';
document.body.style.cssText = 'margin:0;padding:16px;background:var(--hx-color-bg,#121210);color:var(--hx-color-text,#f2f0ea)';
mount(Preview, { target: root });`;
			}
			return null;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (!req.url || (req.url !== '/' && !req.url.startsWith('/__platforms_design__')))
					return next();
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

async function overflow(page: import('@playwright/test').Page) {
	return page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
}

for (const viewport of VIEWPORTS) {
	test(`platforms page renders the prototype layout at ${viewport.id}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__platforms_design__`, { waitUntil: 'networkidle' });

		await expect(page.getByText('Harness Hub: 46% built')).toBeVisible();
		await expect(page.getByText('Open branches')).toBeVisible();
		await expect(page.locator('[data-part="PlatformCard"]').first()).toContainText('iOS');
		expect(await overflow(page)).toBeLessThanOrEqual(1);

		await page.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-platforms.png`) });
		expect(errors).toEqual([]);
	});
}

test('platforms empty, loading and error states render distinctly', async ({ page }) => {
	await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
	await page.setViewportSize({ width: 1440, height: 900 });

	await page.goto(`${baseUrl}/__platforms_design__?state=empty`, { waitUntil: 'networkidle' });
	await expect(page.getByText('No platforms yet.')).toBeVisible();
	await page.screenshot({ path: join(ARTIFACT_DIR, 'desktop-state-empty.png') });

	await page.goto(`${baseUrl}/__platforms_design__?state=loading`, { waitUntil: 'networkidle' });
	await page.screenshot({ path: join(ARTIFACT_DIR, 'desktop-state-loading.png') });
	await expect(page.locator('[data-state="loading"]')).toBeVisible();
	await expect(page.getByText('No platforms yet.')).toHaveCount(0);

	await page.goto(`${baseUrl}/__platforms_design__?state=error`, { waitUntil: 'networkidle' });
	await page.screenshot({ path: join(ARTIFACT_DIR, 'desktop-state-error.png') });
	await expect(page.locator('[data-kind="error"]')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	expect(await overflow(page)).toBeLessThanOrEqual(1);
});
