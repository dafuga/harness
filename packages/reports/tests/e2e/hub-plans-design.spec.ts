import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';
import { comparePixels } from '../../../../scripts/shared-checks/checkUnitPixels';

const ARTIFACT_DIR = process.env.PLANS_DESIGN_SHOTS_DIR ?? 'test-results/plans-design';
const CROPS_DIR = resolve(
	import.meta.dirname,
	'../../../../output/build-plans/prototypes/harness-hub/reference-crops'
);
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

function compareCrop(name: string, actual: Buffer) {
	const refPath = join(CROPS_DIR, `${name}.png`);
	const ref = readFileSync(refPath);
	const result = comparePixels(ref, actual);
	if (result.diff) writeFileSync(join(ARTIFACT_DIR, `${name}.diff.png`), result.diff);
	console.log(`crop-match ${name}: ${result.match.toFixed(2)}%`);
	return result;
}

const ENTRY_ID = '/@plans-design-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plans Design Preview</title></head><body><div id="app" class="home-scheme"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'plans-design-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id === `\0${ENTRY_ID}`) {
				return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/PlansDesignPreview.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
document.body.style.cssText = 'margin:0;background:#191919;color:#f5f4f1;font-family:Inter,system-ui,sans-serif';
mount(Preview, { target: document.getElementById('app') });`;
			}
			return null;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && !req.url?.startsWith('/__plans_design__')) return next();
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

async function overflow(page: Page) {
	return page.evaluate(() => ({
		diff: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		vw: document.documentElement.clientWidth
	}));
}

async function stubRoutes(page: Page) {
	await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
	await page.route('**/api/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ imports: [], prototypes: [] })
		})
	);
}

for (const viewport of VIEWPORTS) {
	test(`plans page renders prototype layout at ${viewport.id}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		await stubRoutes(page);
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__plans_design__`, { waitUntil: 'networkidle' });

		await expect(page.getByText('8 plans · 3 waiting for you')).toBeVisible();
		await expect(page.locator('[data-part="PlanCard"]').first()).toContainText(
			'Agree the shared parts for every Hub page'
		);
		await expect(page.locator('[data-part="PlanCard"]').first()).toContainText('4 of 9 tickets');
		const ov = await overflow(page);
		expect(ov.diff, `overflow at ${viewport.id}`).toBeLessThanOrEqual(1);
		const pageShot = await page.screenshot({
			path: join(ARTIFACT_DIR, `PlansPage-${viewport.id}.png`)
		});
		compareCrop(`page-PlansPage-default-${viewport.id}`, pageShot);
		const cardShot = await page
			.locator('[data-part="PlanCard"]')
			.first()
			.screenshot({
				path: join(ARTIFACT_DIR, `PlanCard-${viewport.id}.png`)
			});
		compareCrop(`component-PlanCard-default-${viewport.id}`, cardShot);
		expect(errors).toEqual([]);
	});
}

test('plans empty, loading and error states render distinctly and compare to crops', async ({
	page
}) => {
	await stubRoutes(page);
	for (const viewport of VIEWPORTS) {
		await page.setViewportSize({ width: viewport.width, height: viewport.height });

		await page.goto(`${baseUrl}/__plans_design__?state=empty`, { waitUntil: 'networkidle' });
		await expect(page.locator('[data-part="EmptyMessage"][data-kind="empty"]')).toBeVisible();
		await expect(page.getByText('No plans yet')).toBeVisible();
		compareCrop(
			`page-PlansPage-empty-${viewport.id}`,
			await page.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-state-empty.png`) })
		);

		await page.goto(`${baseUrl}/__plans_design__?state=loading`, { waitUntil: 'networkidle' });
		await expect(page.locator('[data-part="PlansPage"][aria-busy="true"]')).toBeVisible();
		await expect(page.getByText('Loading…')).toBeVisible();
		compareCrop(
			`page-PlansPage-loading-${viewport.id}`,
			await page.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-state-loading.png`) })
		);

		await page.goto(`${baseUrl}/__plans_design__?state=error`, { waitUntil: 'networkidle' });
		await expect(page.locator('[data-part="EmptyMessage"][data-kind="error"]')).toBeVisible();
		await expect(page.getByText('This page could not load')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
		compareCrop(
			`page-PlansPage-unavailable-${viewport.id}`,
			await page.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-state-error.png`) })
		);
	}
});
