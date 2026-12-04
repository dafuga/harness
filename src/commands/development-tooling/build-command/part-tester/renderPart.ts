// @harness-uid u_kw7hf3onif
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { svelte as sveltePlugin } from '@sveltejs/vite-plugin-svelte';
import type { createServer as viteServer } from 'vite';
import { loadBuildTool } from './loadBuildTool';
import type { PartProps, PartRenderer, RenderedPart, TesterProject } from './partTester.types';

/** The package's own import aliases: `$lib`, and whatever its svelte.config.js declares. */
async function aliases(root: string) {
	const config = await import(pathToFileURL(join(root, 'svelte.config.js')).href).then(
		(module: { default?: { kit?: { alias?: Record<string, string> } } }) => module.default,
		() => undefined
	);
	const declared = Object.entries(config?.kit?.alias ?? {});
	return Object.fromEntries([
		['$lib', join(root, 'src/lib')],
		...declared.map(([name, path]) => [name, resolve(root, path)])
	]);
}

/** Vite and its Svelte plugin, loaded when a renderer is opened and never bundled into the CLI. */
async function rendererTools() {
	const { createServer } = await loadBuildTool<{ createServer: typeof viteServer }>('vite');
	const plugin = '@sveltejs/vite-plugin-svelte';
	const { svelte } = await loadBuildTool<{ svelte: typeof sveltePlugin }>(plugin);
	return { createServer, svelte };
}

/**
 * Load parts as the server renders them, each component's styles included in the rendered head,
 * through a Vite server the tester owns: nothing is read from the project's Vite or test config.
 */
export async function openPartRenderer(
	repo: string,
	project: TesterProject
): Promise<PartRenderer> {
	const root = join(repo, project.root);
	const { createServer, svelte } = await rendererTools();
	const server = await createServer({
		configFile: false,
		root,
		logLevel: 'error',
		appType: 'custom',
		cacheDir: join(repo, '.cache/harness/part-tester/vite'),
		plugins: [svelte({ compilerOptions: { css: 'injected' } })],
		resolve: { alias: await aliases(root) },
		server: { middlewareMode: true, hmr: false, watch: null, ws: false },
		optimizeDeps: { noDiscovery: true, include: [] }
	});
	const { render } = (await server.ssrLoadModule('svelte/server')) as {
		render: (component: unknown, options: { props: PartProps }) => RenderedPart;
	};
	const { createRawSnippet } = (await server.ssrLoadModule('svelte')) as {
		createRawSnippet: (markup: () => { render: () => string }) => unknown;
	};
	let styles: Promise<string> | undefined;
	return {
		project,
		snippet: (html) => createRawSnippet(() => ({ render: () => html })),
		/** The part's component, with the example props it exports from its module script. */
		async part(target: string) {
			const module = await server.ssrLoadModule('/' + relative(root, join(repo, target)));
			return {
				example: module.example as PartProps | undefined,
				examples: module.examples as Record<string, PartProps> | undefined,
				html: (props: PartProps) => render(module.default, { props })
			};
		},
		/** The project's global stylesheets as one text, imports resolved. */
		styles: () =>
			(styles ??= Promise.all(
				project.styles.map((sheet) => server.ssrLoadModule(sheet + '?inline'))
			).then((sheets) => sheets.map((module) => String(module.default)).join('\n'))),
		close: () => server.close()
	};
}
