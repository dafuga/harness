import { sveltekit } from '@sveltejs/kit/vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { profilingPlugins } from '../../vitest.config';

const shellText = {
	name: 'shell-text-import',
	enforce: 'pre' as const,
	load(id: string) {
		return id.endsWith('.sh')
			? `export default ${JSON.stringify(readFileSync(id, 'utf8'))};`
			: null;
	}
};

export default defineConfig(async () => ({
	plugins: [shellText, sveltekit(), ...(await profilingPlugins())],
	test: {
		include: ['test/**/*.test.ts'],
		setupFiles: [fileURLToPath(new URL('../../test/support/gameWorkload.ts', import.meta.url))],
		// Run files sequentially to reduce contention between Git/process-heavy integration fixtures.
		fileParallelism: false
	}
}));
