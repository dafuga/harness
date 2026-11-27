import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { atomicComponents } from '../../src/templates/development-tooling/atomicPreprocess.js';

// The built `.svelte-kit` may be the stamped build other checks capture from. Anything Vitest
// syncs or builds, including a build a test starts, goes to a directory of its own.
const testing = Boolean(process.env.VITEST);

export default {
	kit: {
		adapter: adapter(testing ? { config: 'test/fixtures/wrangler-test-kit.jsonc' } : {}),
		outDir: testing ? '.cache/test-kit' : '.svelte-kit',
		alias: {
			$reports: '../reports/src',
			$desktop: '../desktop/src',
			$shared: '../reports/src/components'
		}
	},
	preprocess: [atomicComponents(), vitePreprocess()]
};
