import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readLiveProjectParts } from './src/lib/explorer/readLiveProjectParts';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { profilingPlugins, testWorkers } from '../../vitest.config';

// Cloudflare has no repository checkout. Include only the catalog and its listed PNGs
// in the server bundle. Never put design files in the public assets directory.
function buildCatalog() {
	const root = join(import.meta.dirname, '../..');
	const snapshot = readLiveProjectParts(root);
	const images: Record<string, string> = {};
	for (const part of [...snapshot.pages, ...snapshot.components]) {
		for (const path of Object.values(part.screenshots ?? {})) {
			const file = path.split('/').at(-1);
			if (!file || !/^[a-z0-9-]+\.png$/.test(file)) throw new Error('Invalid design filename');
			images[file] = readFileSync(join(root, 'design-snapshots/2026-12-18-built', file), 'base64');
		}
	}
	return JSON.stringify({ snapshot, images });
}

export default defineConfig(async () => ({
	plugins: [
		sveltekit(),
		{
			name: 'private-hub-catalog',
			apply: 'build',
			enforce: 'post',
			transform(code, id, options) {
				if (!id.endsWith('/lib/factories/serveExploreApi.ts')) return;
				if (!options?.ssr) throw new Error('The project catalog belongs on the server');
				return 'const __HUB_CATALOG__ = ' + buildCatalog() + ';\n' + code;
			}
		},
		...(await profilingPlugins())
	],
	test: {
		...testWorkers,
		include: ['test/**/*.test.ts']
	}
}));
