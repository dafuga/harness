import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { PNG } from 'pngjs';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR = process.env.AGENTS_DESIGN_SHOTS_DIR ?? 'test-results/agents-design';
const REF_DIR = process.env.AGENTS_REF_DIR ?? '/private/tmp/2dc1pv-sheets/ref-8433/design-ref';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'tablet', width: 834, height: 1194 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const ENTRY_ID = '/@agents-design-entry.js';
const HTML = `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agents Design Preview</title></head><body><div id="app" class="home-scheme"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

const lum = (d: Buffer, idx: number) => 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];

function pixelAgree(ref: PNG, act: PNG, w: number, h: number): number {
	let agree = 0;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * ref.width + x) * 4;
			const j = (y * act.width + x) * 4;
			const close =
				Math.abs(ref.data[i] - act.data[j]) <= 24 &&
				Math.abs(ref.data[i + 1] - act.data[j + 1]) <= 24 &&
				Math.abs(ref.data[i + 2] - act.data[j + 2]) <= 24;
			if (close) agree++;
		}
	}
	return agree / (w * h);
}

function blockSsim(ref: PNG, act: PNG, bx: number, by: number): number {
	let mx = 0;
	let my = 0;
	for (let dy = 0; dy < 8; dy++) {
		for (let dx = 0; dx < 8; dx++) {
			mx += lum(ref.data, ((by + dy) * ref.width + bx + dx) * 4);
			my += lum(act.data, ((by + dy) * act.width + bx + dx) * 4);
		}
	}
	mx /= 64;
	my /= 64;
	let vx = 0;
	let vy = 0;
	let cov = 0;
	for (let dy = 0; dy < 8; dy++) {
		for (let dx = 0; dx < 8; dx++) {
			const a = lum(ref.data, ((by + dy) * ref.width + bx + dx) * 4) - mx;
			const b = lum(act.data, ((by + dy) * act.width + bx + dx) * 4) - my;
			vx += a * a;
			vy += b * b;
			cov += a * b;
		}
	}
	const c1 = (0.01 * 255) ** 2;
	const c2 = (0.03 * 255) ** 2;
	return Math.max(
		0,
		((2 * mx * my + c1) * ((2 * cov) / 64 + c2)) /
			((mx * mx + my * my + c1) * (vx / 64 + vy / 64 + c2))
	);
}

function scoreMatch(refPath: string, actualBuf: Buffer): number | null {
	if (!existsSync(refPath)) return null;
	const ref = PNG.sync.read(readFileSync(refPath));
	const act = PNG.sync.read(actualBuf);
	const w = Math.min(ref.width, act.width);
	const h = Math.min(ref.height, act.height);
	if (!w || !h) return null;
	let ssimSum = 0;
	let blocks = 0;
	for (let by = 0; by + 8 <= h; by += 8) {
		for (let bx = 0; bx + 8 <= w; bx += 8) {
			ssimSum += blockSsim(ref, act, bx, by);
			blocks++;
		}
	}
	return ((pixelAgree(ref, act, w, h) + (blocks ? ssimSum / blocks : 0)) / 2) * 100;
}

function previewPlugin(): Plugin {
	return {
		name: 'agents-design-entry',
		resolveId(id) {
			return id === ENTRY_ID ? `\0${ENTRY_ID}` : null;
		},
		load(id) {
			if (id !== `\0${ENTRY_ID}`) return null;
			return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/AgentsDesignPreview.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/app-theme-light.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-shell.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/opus-quota.css';
document.body.style.cssText = 'margin:0;background:var(--hx-color-background);color:var(--hx-color-text);font-family:Inter,system-ui,sans-serif';
mount(Preview, { target: document.getElementById('app') });`;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && !req.url?.startsWith('/__agents_design__')) return next();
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

async function capture(page: Page, name: string) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (img) => img.decode()));
		await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
	});
	return page.screenshot({
		path: join(ARTIFACT_DIR, name + '.png'),
		animations: 'disabled',
		fullPage: true
	});
}

async function checkRows(page: Page) {
	const heights = await page.locator('[data-part="AgentCard"]').evaluateAll((cards) => {
		const rows = new Map<number, number[]>();
		for (const card of cards) {
			const { top, height } = card.getBoundingClientRect();
			rows.set(top, [...(rows.get(top) ?? []), height]);
		}
		return [...rows.values()];
	});
	for (const row of heights) expect(new Set(row).size).toBe(1);
	if (page.viewportSize()!.width >= 834) expect(heights[0].length).toBeGreaterThan(1);
}

async function checkMap(page: Page, limited: boolean) {
	const card = page.locator('[data-part="AgentCard"]').filter({ hasText: 'Hub Designer' });
	const map = card.locator('[data-part="WayfinderMap"]');
	await expect(map).toContainText('Agree the shared parts for every Hub page');
	await expect(map.getByRole('img', { name: '4 of 9 tickets done' })).toBeVisible();
	await expect(map).toContainText('4 of 9 tickets done');
	await expect(map.locator('[data-segment="done"]')).toHaveCount(4);
	await expect(card.getByText('1 question for you', { exact: true })).toHaveCount(limited ? 0 : 1);
}

async function checkChat(page: Page, limited: boolean) {
	const offline = page.getByRole('button', { name: 'Open chat with RNG Monitor' });
	await expect(page.locator('[data-status="offline"]')).toBeVisible();
	await expect(offline).toHaveCount(limited ? 0 : 1);
	await page.getByRole('button', { name: 'Open chat with Hub Designer' }).click();
	const target = page.getByLabel('Chat target');
	await expect(target).toHaveText('des');
	if (!limited) {
		await offline.click();
		await expect(target).toHaveText('rng');
	}
}

for (const viewport of VIEWPORTS) {
	test(`agents page renders prototype layout at ${viewport.id}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		for (const state of ['default', 'limited', 'empty']) {
			await page.goto(`${baseUrl}/__agents_design__?state=${state}`, { waitUntil: 'networkidle' });
			const limited = state === 'limited';
			const empty = state === 'empty';
			const content = page.locator(
				empty ? '[data-kind="empty"]' : '[data-part="AgentsPage"] [role="status"]'
			);
			await expect(content).toBeVisible();
			if (!empty) {
				await expect(page.locator('[data-part="AgentCard"]')).toHaveCount(8);
				if (limited)
					await expect(page.locator('[data-status="Needs you"]')).toContainText('· needs you');
				else await expect(content).toHaveText('4 running · 3 ready · 1 offline');
				await checkMap(page, limited);
			}
			for (const theme of ['dark', 'light']) {
				await page.evaluate((value) => {
					document.documentElement.dataset.theme = value;
				}, theme);
				const name =
					state === 'default' && theme === 'dark'
						? 'AgentsPage-' + viewport.id
						: [state, theme, viewport.id].join('-');
				const shot = await capture(page, name);
				const match = scoreMatch(join(REF_DIR, name + '.png'), shot);
				if (match !== null) console.log(`MATCH ${name}: ${match.toFixed(1)}%`);
				if (!empty) await checkRows(page);
				if (viewport.width > 640) {
					const title = await page.locator('.hs-page-head').boundingBox();
					const gap = (await content.boundingBox())!.y - title!.y - title!.height;
					expect(gap).toBeCloseTo(empty ? 40 : 4, 0);
				}
				expect(
					await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
				).toBeLessThanOrEqual(1);
			}
			if (!empty) await checkChat(page, limited);
		}
		expect(errors).toEqual([]);
	});
}

test('agents page empty, loading, and error states render distinctly', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`${baseUrl}/__agents_design__?state=empty`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="EmptyMessage"][data-kind="empty"]')).toBeVisible();
	await expect(page.getByText('No agents yet')).toBeVisible();
	const emptyShot = await capture(page, 'state-empty');

	await page.goto(`${baseUrl}/__agents_design__?state=loading`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="EmptyMessage"][data-kind="loading"]')).toBeVisible();
	await expect(page.getByText('Loading agents')).toBeVisible();
	const loadShot = await capture(page, 'state-loading');

	await page.goto(`${baseUrl}/__agents_design__?state=error`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="EmptyMessage"][data-kind="error"]')).toBeVisible();
	await expect(page.getByText('Agents unavailable')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	const errShot = await capture(page, 'state-error');

	expect(emptyShot.equals(loadShot)).toBe(false);
	expect(emptyShot.equals(errShot)).toBe(false);
	expect(loadShot.equals(errShot)).toBe(false);
});

test('AgentCard, QuotaMeter, and StatusLabel render distinct states cleanly', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${baseUrl}/__agents_design__?part=AgentCard`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="AgentCard"]')).toContainText('Chief of Staff');
	await page.locator('[data-part="AgentCard"]').screenshot({
		path: join(ARTIFACT_DIR, 'AgentCard.png')
	});

	await page.goto(`${baseUrl}/__agents_design__?part=QuotaMeter`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="QuotaMeter"]')).toHaveAccessibleName(/60% left/);
	await page.locator('[data-part="QuotaMeter"]').screenshot({
		path: join(ARTIFACT_DIR, 'QuotaMeter.png')
	});

	await page.goto(`${baseUrl}/__agents_design__?part=StatusLabel`, { waitUntil: 'networkidle' });
	await expect(page.locator('[data-part="StatusLabel"]')).toContainText('Opus 5.5 · needs you');
	await page.locator('[data-part="StatusLabel"]').screenshot({
		path: join(ARTIFACT_DIR, 'StatusLabel.png')
	});
});
