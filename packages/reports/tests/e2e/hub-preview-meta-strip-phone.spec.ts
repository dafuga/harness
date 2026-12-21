import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR =
	process.env.PREVIEW_META_STRIP_SHOTS_DIR ?? 'test-results/preview-meta-strip-phone';
const ENTRY_ID = '/@preview-meta-strip-phone-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PreviewMetaStrip Phone</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'preview-meta-strip-phone-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id !== `\0${ENTRY_ID}`) return null;
			return `import { mount } from 'svelte';
import AppPage from '/src/components/projects-sessions/hub-home/AppPage.svelte';
import PrototypePage from '/src/components/projects-sessions/hub-home/PrototypePage.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
const root = document.getElementById('app');
root.className = 'home-scheme';
document.body.style.cssText = 'margin:0;background:#191919;color:#f5f4f1';
const mode = new URLSearchParams(location.search).get('mode') || 'prototype';
const commit = {
	sha: 'a884a9e1234567890abcdef1234567890abcdef1',
	message: 'feat: build HubAppShell, full-height built pages and responsive chrome',
	author: 'Test Author',
	time: '2026-12-21T04:00:00Z',
	branch: 'feat/hub-shell'
};
const commitState = { state: 'branch', branch: 'feat/hub-shell' };
const build = {
	partId: 'HubHomePage',
	status: 'not-compared',
	builtPercent: 100,
	builtCount: 4,
	totalCount: 4,
	comparedLabel: 'Not compared',
	visual: true
};
const buildProgress = {
	title: 'Harness Hub',
	percent: 100,
	builtCount: 122,
	totalCount: 122,
	summary: '122 of 122 parts built.'
};
if (mode === 'app') {
	mount(AppPage, {
		target: root,
		props: {
			projectId: 'harness',
			projectName: 'Harness',
			pageName: 'Projects',
			environments: [],
			commit,
			commitState: { state: 'main', branch: 'main' },
			buildProgress
		}
	});
} else {
	mount(PrototypePage, {
		target: root,
		props: {
			selection: { projectId: 'harness', part: 'HubHomePage', version: '2026-12-18-built' },
			read: async () => ({
				images: [],
				consumers: [],
				messages: [],
				html: '<div style="padding:24px;color:#f5f4f1">Prototype body</div>'
			}),
			close: () => {},
			commit,
			commitState,
			build,
			buildProgress
		}
	});
}`;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (!req.url?.startsWith('/__preview_meta_strip__')) return next();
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
		plugins: [previewPlugin(), svelte({ preprocess: [atomicComponents(), vitePreprocess()] })],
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

for (const mode of ['prototype', 'app'] as const) {
	test(`PreviewMetaStrip does not overlap at 390x844 in ${mode} mode`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`${baseUrl}/__preview_meta_strip__?mode=${mode}`, { waitUntil: 'networkidle' });
		const strip = page.locator('[data-part="PreviewHeaderMeta"]');
		await expect(strip).toBeVisible();
		await expect(strip.locator('[data-part="CommitBadge"]')).toContainText('a884a9e');

		const boxes = await page.evaluate(() => {
			const row = document.querySelector('[data-part="PreviewHeaderMeta"] .pvcm-row');
			const sha = row?.querySelector('.cb-sha')?.getBoundingClientRect();
			const pill = row?.querySelector('.cb-pill-wrap')?.getBoundingClientRect();
			const text = row?.querySelector('.pvcm-text')?.getBoundingClientRect();
			const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
			return {
				shaRight: sha?.right ?? 0,
				pillLeft: pill?.left ?? 0,
				pillRight: pill?.right ?? 0,
				textLeft: text?.left ?? 0,
				overflow
			};
		});
		expect(boxes.shaRight).toBeLessThanOrEqual(boxes.pillLeft + 0.5);
		expect(boxes.pillRight).toBeLessThanOrEqual(boxes.textLeft + 0.5);
		expect(boxes.overflow).toBeLessThanOrEqual(1);

		await page.screenshot({
			path: join(ARTIFACT_DIR, `${mode}-390x844.png`),
			fullPage: false
		});
	});
}
