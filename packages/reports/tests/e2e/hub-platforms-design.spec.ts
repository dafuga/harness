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
	{ id: 'tablet', width: 834, height: 1194 },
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
import '$reports/lib/styles/app-theme-light.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
const root = document.getElementById('app');
root.className = 'home-scheme';
document.body.style.cssText = 'margin:0;padding:16px;background:var(--hx-color-hub-background);color:var(--hx-color-hub-text)';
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

async function capture(page: import('@playwright/test').Page, name: string) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
	});
	expect(await overflow(page)).toBeLessThanOrEqual(1);
	await page.screenshot({ path: join(ARTIFACT_DIR, name + '.png'), fullPage: true, animations: 'disabled' });
}

async function checkOverview(page: import('@playwright/test').Page, phone: boolean) {
	await expect(page.getByText('Harness Hub: 46% built')).toBeVisible();
	await expect(page.getByText('Open branches')).toBeVisible();
	const cards = page.locator('[data-part="PlatformCard"]');
	await expect(cards.first()).toContainText('iOS');
	await expect(cards.nth(0)).toContainText(/Update ready.*4.31.2.*Build 431, TestFlight.*18 Dec/s);
	await expect(cards.nth(1)).toContainText(/Up to date.*4.32.0.*Build 432, signed.*21 Dec/s);
	await expect(cards.nth(2)).toContainText(/Live.*4.31.2.*Commit 07c9a3d.*18 Dec/s);
	await expect(cards.last()).toContainText('No version yet');
	const detail = page.getByRole('region', { name: 'Platforms of this project' });
	const placement = page.getByRole('region', { name: 'What runs where' });
	await expect(detail.getByRole('rowheader')).toHaveText([
		'Runs as', 'Server factories', 'Adapters', 'Pages', 'Components', 'App factories',
		'Built or used', 'Tests'
	]);
	await expect(detail.getByRole('columnheader', { name: /Desktop/ })).toBeVisible();
	await expect(detail.getByRole('columnheader', { name: /Server/ })).toBeVisible();
	await expect(placement.getByText('Command line')).toBeVisible();
	await expect(placement.getByText('Android')).toHaveCount(0);
	for (const region of [detail, placement]) {
		if (!phone) continue;
		expect(await region.evaluate((el) => {
			el.scrollLeft = el.scrollWidth;
			const moved = el.scrollLeft > 0;
			el.scrollLeft = 0;
			return moved;
		})).toBe(true);
	}
}

for (const viewport of VIEWPORTS) {
	for (const theme of ['dark', 'light']) {
		test(`platforms page at ${viewport.id} in ${theme}`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (err) => errors.push(err.message));
			page.on('console', (msg) => {
				if (msg.type() === 'error') errors.push(msg.text());
			});
			await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			for (const state of ['default', 'empty', 'loading', 'error']) {
				await page.goto(`${baseUrl}/__platforms_design__?state=${state}`, { waitUntil: 'networkidle' });
				await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
				if (state === 'default') {
					await checkOverview(page, viewport.id === 'phone');
					const surface = theme === 'dark' ? 'rgb(33, 33, 33)' : 'rgb(241, 240, 237)';
					await expect(page.locator('[data-part="PlatformCard"]').first()).toHaveCSS('background-color', surface);
				} else if (state === 'empty') {
					await expect(page.getByText('No platforms yet.')).toBeVisible();
				} else if (state === 'loading') {
					await expect(page.locator('[data-state="loading"]')).toBeVisible();
					await expect(page.getByText('No platforms yet.')).toHaveCount(0);
				} else {
					await expect(page.locator('[data-kind="error"]')).toBeVisible();
					await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
				}
				await capture(page, `${theme}-${viewport.width}-${state}`);
				if (state === 'default') {
					const matrix = page.getByRole('region', { name: 'What runs where' });
					await matrix.getByRole('button', { name: '29 server factories on Cloudflare Worker' }).click();
					await expect(page.getByRole('button', { name: 'All platforms' })).toBeVisible();
					await expect(page.getByRole('button', { name: 'Server factories 29' })).toHaveAttribute('aria-pressed', 'true');
				}
			}
			expect(errors).toEqual([]);
		});
	}
}
