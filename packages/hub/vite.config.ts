import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { profilingPlugins, testWorkers } from '../../vitest.config';

// Bundle the catalog builder with SvelteKit's $reports/$desktop aliases before running it in Node.
function buildCatalog(): string {
	const root = join(import.meta.dirname, '../..');
	const dir = mkdtempSync(join(tmpdir(), 'harness-hub-catalog-'));
	const outfile = join(dir, 'buildCatalog.mjs');
	try {
		buildSync({
			entryPoints: [join(import.meta.dirname, 'scripts/buildCatalog.ts')],
			bundle: true,
			format: 'esm',
			platform: 'node',
			outfile,
			alias: {
				$reports: join(root, 'packages/reports/src'),
				$desktop: join(root, 'packages/desktop/src'),
				$shared: join(root, 'packages/reports/src/components')
			}
		});
		return execFileSync(process.execPath, [outfile, root], {
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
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
