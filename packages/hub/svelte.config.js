import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { atomicComponents } from '../../src/templates/development-tooling/atomicPreprocess.js';
// Advertise a build only when the server and client come from a clean Git revision.
// A source export or a dirty development tree keeps SvelteKit's normal version.
function publishedVersion() {
	if (process.env.NODE_ENV !== 'production') return {};
	const git = (...args) =>
		execFileSync('git', args, {
			cwd: import.meta.dirname,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	try {
		const commit = git('rev-parse', 'HEAD');
		if (
			!/^[a-f0-9]{40}$/.test(commit) ||
			git('status', '--porcelain', '--untracked-files=normal', ':/')
		)
			return {};
		const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
		// SvelteKit loads this config twice. Both bundles need one build identity.
		const started = Math.trunc(performance.timeOrigin);
		return { version: { name: pkg.version + '-' + commit + '.' + started } };
	} catch {
		return {};
	}
}

export default {
	kit: {
		...publishedVersion(),
		adapter: adapter(),
		alias: {
			$reports: '../reports/src',
			$desktop: '../desktop/src',
			$shared: '../reports/src/components'
		}
	},
	preprocess: [atomicComponents(), vitePreprocess()]
};
