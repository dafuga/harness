// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import type { svelte as sveltePlugin } from '@sveltejs/vite-plugin-svelte';
import type { build as viteBuild } from 'vite';

/** The global the mounting script defines in a page: `partClient.mountPart(target, props)`. */
export const partClientGlobal = 'partClient';

/** The tools the client bundle is built with, loaded once by the renderer. */
export interface ClientTools {
	build: typeof viteBuild;
	svelte: typeof sveltePlugin;
}

/** The module the bundle starts from: it mounts the part's component into a target, as the app does. */
const entryCode = (component: string) => `
import { mount, unmount } from 'svelte';
import Part from ${JSON.stringify(component)};
let mounted;
export function mountPart(target, props) {
	if (mounted) unmount(mounted);
	target.textContent = '';
	mounted = mount(Part, { target, props });
}
`;

/** The client script of a part, bundled on the first ask and kept for the light and dark judgements. */
export function clientBundles(
	tools: ClientTools,
	{ repo, root, alias }: { repo: string; root: string; alias: Record<string, string> }
) {
	const kept = new Map<string, Promise<string>>();
	return (target: string) => {
		const found = kept.get(target);
		if (found) return found;
		const bundled = bundleClient(tools, { root, alias, component: join(repo, target) });
		kept.set(target, bundled);
		return bundled;
	};
}

/**
 * Bundle one part's component for the browser as a plain script that defines `partClient`, so a
 * page can mount it and take clicks. Its style sheets come from the page's head, as the static
 * render has them; an import the build cannot resolve is the failure the caller reports.
 */
export async function bundleClient(
	{ build, svelte }: ClientTools,
	{ root, alias, component }: { root: string; alias: Record<string, string>; component: string }
): Promise<string> {
	const entry = join(root, '__part_client__.js');
	const virtual = {
		name: 'part-client-entry',
		enforce: 'pre' as const,
		resolveId: (id: string) => (id === entry ? id : undefined),
		load: (id: string) => (id === entry ? entryCode(component) : undefined)
	};
	const built = await build({
		root,
		configFile: false,
		logLevel: 'silent',
		plugins: [virtual, svelte({ compilerOptions: { css: 'injected' } })],
		resolve: { alias },
		define: { 'process.env.NODE_ENV': '"production"' },
		build: {
			write: false,
			minify: false,
			assetsInlineLimit: 100_000_000,
			lib: { entry, formats: ['iife'], name: partClientGlobal }
		}
	});
	const [bundle] = Array.isArray(built) ? built : [built];
	if (!('output' in bundle)) throw new Error('The part was not bundled for the browser.');
	return bundle.output[0].code;
}
