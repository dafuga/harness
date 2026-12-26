import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR = process.env.PROJECTS_DESIGN_SHOTS_DIR ?? 'test-results/projects-design';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'tablet', width: 834, height: 1112 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const ENTRY_ID = '/@projects-design-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Projects Design Preview</title></head><body><div id="app" class="home-scheme"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'projects-design-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id === `\0${ENTRY_ID}`) {
				return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/ProjectsDesignPreview.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/app-theme-light.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
document.body.style.cssText = 'margin:0;background:var(--hx-color-hub-background);color:var(--hx-color-hub-text);font-family:Inter,system-ui,sans-serif';
mount(Preview, { target: document.getElementById('app') });`;
			}
			return null;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && !req.url?.startsWith('/__projects_design__')) return next();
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

async function checkLayout(page: Page, width: number, section: string, theme: string) {
	const projects = page.locator('[data-part="ProjectsPage"]');
	const tabs = projects.getByRole('group', { name: 'Project sections' });
	const tab = tabs.getByRole('button', { name: section, exact: true });
	await tab.click();
	await expect(tab).toHaveAttribute('aria-pressed', 'true');
	const progress = projects.locator('.bp-card');
	const fill = theme === 'dark' ? 'rgb(33, 33, 33)' : 'rgb(241, 240, 237)';
	await expect(progress).toHaveCSS('background-color', fill);
	if (section === 'Platforms') {
		await expect(projects.locator('[data-part="PlatformCard"]').first()).toHaveCSS('background-color', fill);
	}
	const top = await tabs.evaluate((el) => el.getBoundingClientRect().top);
	expect(await progress.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top);
	if (width === 390 && section !== 'Platforms') {
		const search = projects.getByRole('searchbox');
		const bottom = await tabs.evaluate((el) => el.getBoundingClientRect().bottom);
		expect(await search.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom);
	}
	if (width > 390) {
		const [title, summary, action] = await page
			.locator('.hs-page-title, .proj-summary, [data-action="open-app"]')
			.evaluateAll((nodes) => nodes.map((node) => {
				const rect = node.getBoundingClientRect();
				return { left: rect.left, top: rect.top, bottom: rect.bottom, center: rect.top + rect.height / 2 };
			}));
		expect(summary.left).toBeCloseTo(title.left, 0);
		expect(summary.top - title.bottom).toBeGreaterThanOrEqual(0);
		expect(summary.top - title.bottom).toBeLessThanOrEqual(4);
		expect(Math.abs(action.center - (title.top + summary.bottom) / 2)).toBeLessThan(2);
	}
	expect((await overflow(page)).diff).toBeLessThanOrEqual(1);
}

for (const viewport of VIEWPORTS) {
	for (const theme of ['dark', 'light']) {
		test(`project sections at ${viewport.width} in ${theme}`, async ({ page }) => {
			await stubRoutes(page);
			await page.route('**/api/projects/harness/platforms', (route) => route.fulfill({
				json: {
					projectId: 'harness', revision: 'sample',
					platforms: [{
						id: 'web', name: 'Web', description: 'Browser', path: 'web', status: 'Ready',
						technology: 'Web', version: null, build: null, recordedAt: null, adapters: []
					}]
				}
			}));
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await page.goto(`${baseUrl}/__projects_design__`, { waitUntil: 'networkidle' });
			await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
			for (const section of ['Pages', 'Components', 'Platforms']) {
				await checkLayout(page, viewport.width, section, theme);
				await page.locator('.hs-page-title').scrollIntoViewIfNeeded();
				await page.evaluate(async () => {
					await document.fonts.ready;
					await Promise.all(Array.from(document.images, (image) => image.decode()));
				});
				await page.screenshot({ path: join(ARTIFACT_DIR, `${section}-${theme}-${viewport.width}.png`) });
			}
		});
	}

	test(`projects page renders prototype layout at ${viewport.id}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		await stubRoutes(page);
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__projects_design__`, { waitUntil: 'networkidle' });

		await expect(page.getByText('Harness Hub: 46% built')).toBeVisible();
		await expect(page.locator('[data-part="PartCard"]').first()).toContainText('Tasks');
		await expect(page.locator('[data-part="PartCard"] img').first()).toBeVisible();
		const ov = await overflow(page);
		expect(ov.diff, `overflow at ${viewport.id}`).toBeLessThanOrEqual(1);
		await page.screenshot({ path: join(ARTIFACT_DIR, `ProjectsPage-${viewport.id}.png`) });
		expect(errors).toEqual([]);
	});
}

test('projects empty, loading and error states render distinctly', async ({ page }) => {
	await stubRoutes(page);
	await page.setViewportSize({ width: 1440, height: 900 });

	await page.goto(`${baseUrl}/__projects_design__?state=empty`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="EmptyMessage"][data-kind="empty"]')).toBeVisible();
	await expect(page.getByText('No pages yet')).toBeVisible();
	await page.screenshot({ path: join(ARTIFACT_DIR, 'desktop-state-empty.png') });

	await page.goto(`${baseUrl}/__projects_design__?state=loading`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="ProjectsPageSkeleton"][aria-busy="true"]')).toBeVisible();
	await expect(page.locator('[data-part="EmptyMessage"][data-kind="loading"]')).toBeVisible();
	await page.screenshot({ path: join(ARTIFACT_DIR, 'desktop-state-loading.png') });

	await page.goto(`${baseUrl}/__projects_design__?state=error`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="EmptyMessage"][data-kind="error"]')).toBeVisible();
	await expect(page.getByText('This page could not load')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	await page.screenshot({ path: join(ARTIFACT_DIR, 'desktop-state-error.png') });
});
