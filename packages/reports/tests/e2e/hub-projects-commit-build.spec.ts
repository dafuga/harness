import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR =
	process.env.PROJECTS_COMMIT_BUILD_SHOTS_DIR ?? 'test-results/projects-commit-build';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const ENTRY_ID = '/@projects-commit-build-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Projects Commit and Build Preview</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'projects-commit-build-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id === `\0${ENTRY_ID}`) {
				return `import { mount } from 'svelte';
import Preview from '/tests/e2e/support/component-previews/ProjectsCommitBuildPreview.svelte';
mount(Preview, { target: document.getElementById('app') });`;
			}
			return null;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && req.url !== '/__projects_commit_build__') return next();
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
	test(`projects commit and build integration renders cleanly at ${viewport.id}`, async ({
		page
	}) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});

		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__projects_commit_build__`, { waitUntil: 'networkidle' });
		await expect(page.getByText('Harness Hub: 48% built').first()).toBeVisible();
		await expect(page.getByText('In the real app').first()).toBeVisible();
		await expect(page.getByText('Compare two').first()).toBeVisible();
		await expect(page.getByText('1 file changed').first()).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Platforms' }).first()).toBeVisible();

		const overflow = await page.evaluate(() => {
			const diff = document.documentElement.scrollWidth - document.documentElement.clientWidth;
			if (diff <= 1) return { diff, offenders: [] as string[] };
			const vw = document.documentElement.clientWidth;
			const offenders = [...document.querySelectorAll('*')]
				.filter((el) => el.getBoundingClientRect().right > vw + 1)
				.slice(0, 8)
				.map(
					(el) => `${el.tagName}.${el.className}(${Math.round(el.getBoundingClientRect().right)})`
				);
			return { diff, offenders };
		});
		expect(overflow.diff, JSON.stringify(overflow.offenders)).toBeLessThanOrEqual(1);

		for (const sectionId of [
			'sec-projects',
			'sec-part-card',
			'sec-part-detail',
			'sec-history-view',
			'sec-diff-view',
			'sec-platforms'
		]) {
			const loc = page.locator(`#${sectionId}`);
			await loc.scrollIntoViewIfNeeded();
			await loc.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-${sectionId}.png`) });
		}
		expect(errors).toEqual([]);
	});
}
