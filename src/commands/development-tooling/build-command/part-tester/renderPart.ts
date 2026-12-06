// @harness-uid u_kw7hf3onif
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { svelte as sveltePlugin } from '@sveltejs/vite-plugin-svelte';
import type {
	EnvironmentModuleNode,
	build as viteBuild,
	createServer as viteServer,
	ViteDevServer
} from 'vite';
import { loadBuildTool } from './loadBuildTool';
import { bundleClient } from './partInteractClient';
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

/** A style sheet a module imports for its effect, as `import './sidebar-base.css'`: no query. */
const sheet = /\.(?:css|scss|sass|less|styl|stylus|pcss|postcss|sss)$/;

/**
 * Every style sheet the part's module imports, itself or through the modules it imports, in the
 * order the app loads them: depth first, each import in source order, each sheet once. The SSR
 * render drops them, so without them a part is drawn in the global styles alone.
 */
async function importedSheets(server: ViteDevServer, url: string): Promise<string[]> {
	const found: string[] = [];
	const seen = new Set<EnvironmentModuleNode>();
	const walk = (node: EnvironmentModuleNode) => {
		if (seen.has(node)) return;
		seen.add(node);
		if (sheet.test(node.url)) found.push(node.url);
		for (const child of node.importedModules) walk(child);
	};
	const root = await server.environments.ssr.moduleGraph.getModuleByUrl(url);
	if (root) walk(root);
	return found;
}

/** The sheets a part imports, as one style element to go before its own styles: none, nothing. */
async function sheetsOf(server: ViteDevServer, url: string): Promise<string> {
	const inline = (sheet: string) =>
		server.ssrLoadModule(sheet + '?inline').then((module) => String(module.default));
	const texts = await Promise.all((await importedSheets(server, url)).map(inline));
	return texts.length ? `<style>${texts.join('\n')}</style>` : '';
}

/** Vite and its Svelte plugin, loaded when a renderer is opened and never bundled into the CLI. */
async function rendererTools() {
	const { createServer, build } = await loadBuildTool<{
		createServer: typeof viteServer;
		build: typeof viteBuild;
	}>('vite');
	const plugin = '@sveltejs/vite-plugin-svelte';
	const { svelte } = await loadBuildTool<{ svelte: typeof sveltePlugin }>(plugin);
	return { createServer, build, svelte };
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
	const { createServer, build, svelte } = await rendererTools();
	const alias = await aliases(root);
	const server = await createServer({
		configFile: false,
		root,
		logLevel: 'error',
		appType: 'custom',
		cacheDir: join(repo, '.cache/harness/part-tester/vite'),
		plugins: [svelte({ compilerOptions: { css: 'injected' } })],
		resolve: { alias },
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
	const clients = new Map<string, Promise<string>>();
	return {
		project,
		snippet: (html) => createRawSnippet(() => ({ render: () => html })),
		/**
		 * The part's component, with the example props it exports from its module script. Its
		 * render's head carries the sheets it imports ahead of its own styles, as the app loads them.
		 */
		async part(target: string) {
			const url = '/' + relative(root, join(repo, target));
			const module = await server.ssrLoadModule(url);
			const imported = await sheetsOf(server, url);
			const html = (props: PartProps) => {
				const { head, body } = render(module.default, { props });
				return { head: imported + head, body };
			};
			return {
				example: module.example as PartProps | undefined,
				examples: module.examples as Record<string, PartProps> | undefined,
				html
			};
		},
		/** The part bundled for the browser, to mount it and take clicks; built once for each part. */
		client(target: string) {
			const found = clients.get(target);
			if (found) return found;
			const component = join(repo, target);
			const bundled = bundleClient({ build, svelte }, { root, alias, component });
			clients.set(target, bundled);
			return bundled;
		},
		/** The project's global stylesheets as one text, imports resolved. */
		styles: () =>
			(styles ??= Promise.all(
				project.styles.map((sheet) => server.ssrLoadModule(sheet + '?inline'))
			).then((sheets) => sheets.map((module) => String(module.default)).join('\n'))),
		close: () => server.close()
	};
}
