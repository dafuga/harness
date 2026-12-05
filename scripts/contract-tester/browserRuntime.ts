// @harness-uid u_7dmwhj6vri
import { chromium } from '@playwright/test';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { atomicComponents } from '../../src/templates/development-tooling/atomicPreprocess.js';
import { executeBrowserCase } from './executeBrowserCase';
import type { BoundBrowser } from './caseSchema.types';

const fixture = '\0contract-fixture';
const entryFile = 'fixture.js';

/** Compile the cohort once so isolated browser contexts share the same built components. */
async function buildAssets(root: string, sources: string[]) {
	const alias = {
		$shared: join(root, 'packages/reports/src/components'),
		$reports: join(root, 'packages/reports/src'),
		$desktop: join(root, 'packages/desktop/src')
	};
	const result = await build({
		root,
		configFile: false,
		envFile: false,
		publicDir: false,
		logLevel: 'error',
		plugins: [
			svelte({
				configFile: false,
				preprocess: [atomicComponents({ aliases: alias }), vitePreprocess()]
			}),
			{
				name: 'harness-contract-fixture',
				resolveId: (id) => (id === 'contract-fixture' ? fixture : undefined),
				load: (id) => (id === fixture ? fixtureEntry(sources) : undefined)
			}
		],
		resolve: { alias },
		build: {
			write: false,
			minify: false,
			modulePreload: { polyfill: false },
			rollupOptions: {
				input: 'contract-fixture',
				preserveEntrySignatures: 'strict',
				output: { entryFileNames: entryFile }
			}
		}
	});
	if (Array.isArray(result) || !('output' in result))
		throw new Error('Expected one fixture build.');
	return new Map(
		result.output.map((asset) => [
			asset.fileName,
			asset.type === 'chunk' ? asset.code : asset.source
		])
	);
}

function fixtureEntry(sources: string[]) {
	const runtime = fileURLToPath(new URL('./mountBrowser.ts', import.meta.url));
	const imports = sources.map((source) => `() => import(${JSON.stringify(source)})`);
	return `import { mountFixture } from ${JSON.stringify(runtime)};
const components = [${imports.join(',')}];
export async function mount(index, props, slots) {
  const { default: Component } = await components[index]();
  await mountFixture(Component, props, slots);
}`;
}

export async function startBrowserRuntime(root: string, sources: string[]) {
	const assets = await buildAssets(root, sources);
	const components = new Map(sources.map((source, index) => [source, index]));
	const http = createHttpServer((request, response) => {
		const file = request.url?.slice(1) ?? '';
		if (file === '') {
			response.writeHead(200, { 'Content-Type': 'text/html' });
			response.end('<!doctype html><body></body>');
			return;
		}
		const asset = assets.get(file);
		const mime = assetTypes.get(extname(file)) ?? 'application/octet-stream';
		response.writeHead(asset === undefined ? 404 : 200, { 'Content-Type': mime });
		response.end(asset);
	});
	const close = () => new Promise<void>((done) => http.close(() => done()));
	try {
		http.listen(0, '127.0.0.1');
		await once(http, 'listening');
		const address = http.address();
		if (!address || typeof address === 'string') throw new Error('Missing fixture server address.');
		const browser = await chromium.launch({ headless: true });
		const origin = `http://127.0.0.1:${address.port}`;
		return {
			run: (test: BoundBrowser) =>
				executeBrowserCase(
					browser,
					{ origin, entryFile },
					test,
					components.get(test.target.source)!
				),
			async close() {
				try {
					await browser.close();
				} finally {
					await close();
				}
			}
		};
	} catch (error) {
		await close();
		throw error;
	}
}

const assetTypes = new Map([
	['.js', 'text/javascript'],
	['.css', 'text/css'],
	['.svg', 'image/svg+xml'],
	['.woff2', 'font/woff2']
]);
