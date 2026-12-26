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
import '$reports/lib/styles/app-theme-light.css';
import Collection from '$plans/HubPlansCollection.svelte';
import { workspaceReader } from '$plans/HubPlansCollection.model';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
document.body.style.cssText = 'margin:0;background:#191919;color:#f5f4f1;font-family:Inter,system-ui,sans-serif';
const target = document.getElementById('app');
const params = new URLSearchParams(location.search);
if (!params.has('collection')) mount(Preview, { target });
else {
  document.documentElement.dataset.theme = params.get('theme');
  document.body.style.background = 'var(--hx-color-hub-background)';
  target.style.padding = 'var(--hx-space-16)';
  const plans = [
    { id:'map', title:'Agree the shared parts for every Hub page', state:'in-review' },
    { id:'ready', title:'Every Hub page from one set of parts', state:'in-progress',
      done:3, total:8, prototypeReady:true, commentCount:2 },
    { id:'draft', title:'Explore the next layout', state:'draft' }
  ].map(p => ({ project:'Harness', updatedAt:'2026-12-21', steps:[], done:0, total:0, ...p }));
  const rows = ['map','draft'].map((itemId,i) => ({
    itemId, state:i ? 'queued':'running', model:'claude-opus-5-5',
    map:'https://github.com/example/hub/issues/' + (42+i),
    mapProgress:{done:i ? 0:4,total:9,working:2,blocked:1}
  }));
  const state = params.get('state');
  mount(Collection, { target, props:{
    reader:workspaceReader('owner','owner'), plans:state==='empty'?[]:state==='error'?null:plans,
    overview:{projects:[{rows}]}, agents:[{itemId:'ready',state:'working',model:'Opus 5.5'}],
    reviewCounts:new Map([['ready',2]]), openPlan:id=>target.dataset.open=id, refresh:()=>{}
  }});
}`;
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
				$plans: resolve('../hub/src/components/projects-sessions'),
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

for (const width of [390, 834, 1440]) {
	test(`Hub Plans collection at ${width}px`, async ({ page }) => {
		await stubRoutes(page);
		await page.setViewportSize({ width, height: width === 834 ? 1194 : width === 390 ? 844 : 900 });
		const cards = page.locator('[data-query="plans"] [data-part="PlanCard"]');
		for (const theme of ['dark', 'light']) {
			for (const state of ['default', 'empty', 'error']) {
				await page.goto(`${baseUrl}/__plans_design__?collection&theme=${theme}&state=${state}`);
				if (state === 'default') {
					await expect(cards).toHaveCount(3);
					await expect(cards.first()).toContainText('4 of 9 tickets');
					await expect(cards.nth(1)).toContainText('prototype ready · 2 comments');
					await expect(cards.last()).toContainText('Map with 9 tickets, waiting for you');
					await expect(cards.last().locator('[data-segment]')).toHaveCount(0);
				} else {
					await expect(page.locator(`[data-part="EmptyMessage"][data-kind="${state}"]`)).toBeVisible();
				}
				await page.evaluate(async () => {
					await document.fonts.ready;
					await Promise.all([...document.images].map(image => image.decode()));
				});
				expect((await overflow(page)).diff).toBeLessThanOrEqual(1);
				await page.screenshot({ path: join(ARTIFACT_DIR, `${theme}-${state}-${width}.png`), fullPage: true });
				if (state !== 'default') continue;
				await expect.soft(cards.first()).toContainText('Opus 5.5 · needs you', { timeout: 500 });
				await expect.soft(cards.nth(1)).toContainText('2 builds to review', { timeout: 500 });
				await expect(cards.last()).not.toContainText('Opus');
				const bars = cards.first().locator('[data-segment]');
				await expect(bars).toHaveCount(9);
				const colors = await bars.evaluateAll(items => items.map(el => getComputedStyle(el).backgroundColor));
				expect(new Set(colors).size).toBe(4);
				await cards.nth(1).click();
				await expect(page.locator('#app')).toHaveAttribute('data-open', 'ready');
			}
		}
	});
}
