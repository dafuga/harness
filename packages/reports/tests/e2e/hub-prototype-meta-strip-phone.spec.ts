import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR =
	process.env.PROTOTYPE_META_STRIP_SHOTS_DIR ?? 'test-results/prototype-meta-strip';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const ENTRY_ID = '/@prototype-meta-strip-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prototype Meta Strip Phone</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'prototype-meta-strip-entry',
		resolveId(id) {
			return id === ENTRY_ID ? `\0${ENTRY_ID}` : null;
		},
		load(id) {
			if (id !== `\0${ENTRY_ID}`) return null;
			return `import { mount } from 'svelte';
import PrototypePage from '/src/components/projects-sessions/hub-home/PrototypePage.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
const root = document.getElementById('app');
root.className = 'home-scheme';
document.body.style.cssText = 'margin:0;background:var(--hx-color-bg,#121210);color:var(--hx-color-text,#f2f0ea)';
const html = '<!doctype html><html><body style="margin:0;padding:16px;font:14px sans-serif;background:#101820;color:#eef2f7">Prototype preview</body></html>';
mount(PrototypePage, {
	target: root,
	props: {
		selection: { projectId: 'harness', branch: 'feat/long-branch-name', commit: 'a884a9e1234567890abcdef1234567890abcdef1', version: '2026-12-18-built', part: 'HubHomePage' },
		pageName: 'HubHomePage',
		commit: {
			sha: 'a884a9e1234567890abcdef1234567890abcdef1',
			message: 'feat: HubAppShell, full-height built pages and responsive commit strip',
			author: 'Test Author',
			time: 'today 08:40',
			branch: 'feat/long-branch-name'
		},
		commitState: { state: 'branch', branch: 'feat/long-branch-name' },
		build: { partId: 'HubHomePage', status: 'built-differs', builtPercent: 100, matchPercent: 65 },
		buildProgress: { title: 'Harness Hub', percent: 48, builtCount: 58, totalCount: 122 },
		read: async () => ({ images: [], html, messages: [], consumers: [], image: async () => '' }),
		close: () => {}
	}
});`;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && req.url !== '/__prototype_meta_strip__') return next();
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

for (const viewport of VIEWPORTS) {
	test(`PrototypePage branch-pill PreviewMetaStrip has flex:none and no overlap at ${viewport.id}`, async ({
		page
	}) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__prototype_meta_strip__`, { waitUntil: 'networkidle' });

		const metaStrip = page.locator('[data-part="PreviewHeaderMeta"]');
		await expect(metaStrip).toBeVisible();
		await expect(metaStrip).toContainText('a884a9e');
		await expect(metaStrip).toContainText('branch');
		await expect(metaStrip).toContainText('feat: HubAppShell');

		const checks = await metaStrip.evaluate((el) => {
			const sha = el.querySelector('.cb-sha');
			const cbPill = el.querySelector('.cb-pill-wrap');
			const bbgPill = el.querySelector('.bbg-pill-wrap');
			const text = el.querySelector('.pvcm-text');
			const intersects = (a: Element | null, b: Element | null) => {
				if (!a || !b) return false;
				const ra = a.getBoundingClientRect();
				const rb = b.getBoundingClientRect();
				return !(
					ra.right <= rb.left + 1 ||
					rb.right <= ra.left + 1 ||
					ra.bottom <= rb.top + 1 ||
					rb.bottom <= ra.top + 1
				);
			};
			return {
				cbPillFlexShrink: cbPill ? getComputedStyle(cbPill).flexShrink : null,
				bbgPillFlexShrink: bbgPill ? getComputedStyle(bbgPill).flexShrink : null,
				shaPillOverlap: intersects(sha, cbPill),
				shaTextOverlap: intersects(sha, text),
				pillTextOverlap: intersects(cbPill, text)
			};
		});

		expect(checks).toEqual({
			cbPillFlexShrink: '0',
			bbgPillFlexShrink: '0',
			shaPillOverlap: false,
			shaTextOverlap: false,
			pillTextOverlap: false
		});

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(1);
		await page.screenshot({
			path: join(ARTIFACT_DIR, `${viewport.id}-prototype-branch-pill.png`),
			fullPage: true
		});
		expect(errors).toEqual([]);
	});
}
