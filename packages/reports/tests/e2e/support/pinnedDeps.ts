import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * For a spec that starts its own dev server: a cache no other worker writes, and dependencies
 * bundled once before the server answers. Found while a page loads, a dependency makes Vite
 * rebuild the bundle and the chunks that page already asked for answer 404.
 */
export function pinnedDeps(): Plugin {
	const cacheDir = resolve('node_modules', '.vite-specs', String(process.pid));
	return {
		name: 'pinned-deps',
		// A spec's entry is virtual and cannot be scanned, so every component is named instead.
		config: () => ({ cacheDir, optimizeDeps: { entries: ['src/components/**/*.svelte'] } }),
		closeBundle: () => rmSync(cacheDir, { recursive: true, force: true })
	};
}
