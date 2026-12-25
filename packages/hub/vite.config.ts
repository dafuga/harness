import { pageViewsPlugin } from '../../scripts/UIBuildFactory.views';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { resourceWorkers } from '../../src/utils/execution-runtimes/resourceWorkers';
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
		pageViewsPlugin(join(import.meta.dirname, '../..')),
		sveltekit(),
		{
			name: 'private-hub-catalog',
			apply: 'build',
			enforce: 'post',
			transform(code, id, options) {
				if (!id.endsWith('/lib/factories/PartsServerFactory.explore.ts')) return;
				if (!options?.ssr) throw new Error('The project catalog belongs on the server');
				return 'const __HUB_CATALOG__ = ' + buildCatalog() + ';\n' + code;
			}
		},
		...(await profilingPlugins())
	],
	test: {
		...testWorkers,
		// Only shared checks with a multi-CPU reservation opt in. Serial retries stay at one.
		...resourceWorkers(
			process.env,
			Math.min(4, Number(process.env.HARNESS_RESOURCE_UNIT_WORKERS) || 1)
		),
		include: ['test/**/*.test.ts']
	}
}));
