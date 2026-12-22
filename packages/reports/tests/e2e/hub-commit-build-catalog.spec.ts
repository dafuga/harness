import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR = process.env.COMMIT_BUILD_SHOTS_DIR ?? 'test-results/commit-build-catalog';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const ENTRY_ID = '/@commit-build-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Commit and Build Catalog</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function catalogPlugin(): Plugin {
	return {
		name: 'commit-build-catalog-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id === `\0${ENTRY_ID}`) {
				return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/CommitBuildCatalogPreview.svelte';
mount(Preview, { target: document.getElementById('app') });`;
			}
			return null;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && req.url !== '/__commit_build_catalog__') return next();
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
		plugins: [
			pinnedDeps(),
			catalogPlugin(),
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

for (const viewport of VIEWPORTS) {
	test(`commit and build catalog states render cleanly at ${viewport.id}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});

		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__commit_build_catalog__`, { waitUntil: 'networkidle' });
		await expect(page.getByText('Harness Hub: 48% built')).toBeVisible();
		await expect(page.getByText('Looks 76% like the prototype')).toBeVisible();
		await expect(page.getByText('Latest on main', { exact: true }).first()).toBeVisible();
		await expect(page.getByText('2 commits behind main', { exact: true }).first()).toBeVisible();
		await expect(page.getByText('On hub/focus-ring', { exact: true }).first()).toBeVisible();
		await expect(page.getByText('Compare two', { exact: true }).first()).toBeVisible();
		await expect(
			page.getByText('Now tap the second commit', { exact: true }).first()
		).toBeVisible();
		await expect(page.getByText('1 file changed', { exact: true }).first()).toBeVisible();
		await expect(page.getByText('Built, differs', { exact: true }).first()).toBeVisible();

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(1);

		for (const sectionId of [
			'sec-build-progress',
			'sec-commit-badge',
			'sec-history-list',
			'sec-build-badge',
			'sec-commit-diff'
		]) {
			const loc = page.locator(`#${sectionId}`);
			await loc.scrollIntoViewIfNeeded();
			await loc.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-${sectionId}.png`) });
		}
		expect(errors).toEqual([]);
	});
}
