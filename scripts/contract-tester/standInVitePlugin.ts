import { isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import type { ModuleStandIn } from './standIns.types';
import type { AstNode, ImportUse, StandInPlugins } from './standInVitePlugin.types';

/** Loaded by every generated stand-in module, through the Vite server that serves the row. */
export const STAND_IN_RUNTIME = fileURLToPath(new URL('./standInRuntime.ts', import.meta.url));

const PREFIX = '\0harness-contract-stand-in/';
const LOOKUP = 'harness-contract-stand-in-lookup';
const SCRIPT = /\.(svelte|[cm]?[jt]sx?)$/;
const VERSION_QUERY = /^v=[\w-]+$/;

/** The file a module id stands for, or null when a query asks for another form of the file. */
function moduleFile(id: string): string | null {
	const [file, query] = id.split('?');
	return query === undefined || VERSION_QUERY.test(query) ? file : null;
}

function exportNames(spec: ModuleStandIn): string[] {
	const fromFunctions = spec.functions.map((fn) => fn.path.split('.')[0]);
	return [...new Set([...Object.keys(spec.exports), ...fromFunctions])];
}

/** Source text of the module that replaces a file: the listed exports and nothing else. */
export function standInModuleSource(spec: ModuleStandIn): string {
	const names = exportNames(spec);
	const data = JSON.stringify({ exports: spec.exports, functions: spec.functions });
	return [
		`import { moduleExports } from ${JSON.stringify(STAND_IN_RUNTIME)};`,
		`const made = moduleExports(${data});`,
		...names.map((name, i) => `const e${i} = made[${JSON.stringify(name)}];`),
		`export { ${names.map((name, i) => `e${i} as ${name}`).join(', ')} };`
	].join('\n');
}

function specifierName(node: AstNode | undefined): string {
	return String(node?.name ?? node?.value ?? '');
}

/** Names a statement takes from another module (a namespace import takes what is listed). */
function importUse(node: AstNode): ImportUse | null {
	const source = node.source?.value;
	if (typeof source !== 'string') return null;
	const specifiers = node.specifiers ?? [];
	if (node.type === 'ImportDeclaration') {
		const named = specifiers.filter((s) => s.type !== 'ImportNamespaceSpecifier');
		const names = named.map((s) =>
			s.type === 'ImportDefaultSpecifier' ? 'default' : specifierName(s.imported)
		);
		return { source, names };
	}
	if (node.type !== 'ExportNamedDeclaration') return null;
	return { source, names: specifiers.map((s) => specifierName(s.local)) };
}

function standInIndex(id: string | undefined): number {
	return id?.startsWith(PREFIX) ? Number.parseInt(id.slice(PREFIX.length), 10) : -1;
}

/** The plugin that answers every import of a listed file with its stand-in module. */
function replacePlugin(modules: ModuleStandIn[]): Plugin {
	// What each stand-in replaces: its file, or what a SvelteKit specifier (`$app/state`) resolves to.
	let targets: Promise<string[]> | undefined;
	// Marks the lookups below, so a plugin that resolves on their behalf is not kept waiting for them.
	const custom = { [LOOKUP]: true };
	return {
		name: 'harness-contract-stand-ins',
		enforce: 'pre',
		async resolveId(source, importer, options) {
			if (source.startsWith(PREFIX)) return source;
			if (options.custom?.[LOOKUP]) return null;
			targets ??= Promise.all(
				modules.map(async ({ file }) => {
					if (isAbsolute(file)) return file;
					const named = await this.resolve(file, undefined, { skipSelf: true, custom });
					return moduleFile(named?.id ?? '') ?? file;
				})
			);
			const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
			const at = resolved ? (await targets).indexOf(moduleFile(resolved.id) ?? '') : -1;
			return at === -1 ? null : `${PREFIX}${at}.js`;
		},
		load: (id) => (id.startsWith(PREFIX) ? standInModuleSource(modules[standInIndex(id)]) : null)
	};
}

/** The first name a statement imports from a stand-in that the stand-in does not export. */
function unlisted(use: ImportUse | null, at: number, listed: string[][]): string | undefined {
	return at === -1 ? undefined : use?.names.find((name) => !listed[at].includes(name));
}

/**
 * Vite plugins that replace each listed file (absolute path) for every import that resolves to
 * it. An import of a name the stand-in does not list fails the load and is recorded in `faults`,
 * so a missing export is never read as `undefined`.
 */
export function standInPlugins(modules: ModuleStandIn[], field: string, root: string) {
	const listed = modules.map(exportNames);
	const faults: string[] = [];
	const check: Plugin = {
		name: 'harness-contract-stand-in-imports',
		enforce: 'post',
		async transform(code, id) {
			const file = id.startsWith('\0') ? null : moduleFile(id);
			if (!file || !SCRIPT.test(file) || !/\b(import|export)\b/.test(code)) return null;
			const body = (this.parse(code) as unknown as { body: AstNode[] }).body;
			for (const use of body.map(importUse)) {
				const at = use ? standInIndex((await this.resolve(use.source, id))?.id) : -1;
				const missing = unlisted(use, at, listed);
				if (missing === undefined) continue;
				const named = modules[at].file;
				const from = isAbsolute(named) ? relative(root, named) : named;
				const fault = `${field}[${at}]: ${relative(root, file)} imports ${JSON.stringify(missing)} from ${from}, which the stand-in does not export.`;
				faults.push(fault);
				this.error(fault);
			}
			return null;
		}
	};
	return { plugins: [replacePlugin(modules), check], faults } satisfies StandInPlugins;
}
