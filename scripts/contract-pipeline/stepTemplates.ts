// @harness-uid u_h2cj5iwl23

/** One starting shape per kind of file; the contract fills it in. Every module kind has one. */
export const templates = {
	types:
		'// Types only: export type / export interface with every field, optional mark and literal union the contract names. No runtime code.',
	error:
		'export class NameError extends Error {\n\tconstructor(message: string) {\n\t\tsuper(message);\n\t\tthis.name = "NameError";\n\t}\n}',
	component:
		'<script lang="ts">\n\t// imports from the dependencies\n\tinterface Props {\n\t\t// every prop the contract names, with its type\n\t}\n\tlet { /* props with their defaults; $bindable() for a two-way prop */ }: Props = $props();\n\t// $state and $derived values, then one function per user action\n</script>\n\n<!-- markup: every role, label, class, attribute and text the contract checks read; handlers as onclick={...} -->',
	page: '<script lang="ts">\n\t// imports from the dependencies\n\tlet { data /* the load result the contract names; children for a layout */ } = $props();\n\t// $derived values read from data, then one function per user action\n</script>\n\n<!-- markup: every heading, role, label, link and text the contract checks read; {@render children()} in a layout -->',
	class:
		'// imports from the dependencies and from the other files of this module\nexport class Name {\n\tconstructor(/* what the contract inputs name */) {}\n\t// one public method per contract output: validate first, throw the contract error class with its exact message, then do the work\n}',
	function:
		'// imports from the dependencies and from the other files of this module\n// one exported function per contract output, with the exact name, parameters and return type\nexport function name(/* the contract inputs */): ReturnType {\n\t// validate first and throw the contract error with its exact message, then compute and return the value\n}',
	store:
		'// imports from the dependencies\n// state lives in $state fields; values computed from it in $derived; one method per contract action\nclass NameStore {\n\tvalue = $state(/* the contract default */);\n\t// readonly derived = $derived(...);\n\t// action(input) { validate, then assign the state }\n}\nexport const name = new NameStore();',
	endpoint:
		"// imports from the dependencies\nimport { error, json } from '@sveltejs/kit';\nimport type { RequestHandler } from './$types';\n\n// one exported handler per method the contract names\nexport const GET: RequestHandler = async ({ url, params, request, locals }) => {\n\t// read and validate the input; error(status, message) with the exact status and message of the contract\n\treturn json(/* the exact body shape of the contract */);\n};",
	script:
		'// imports from the dependencies\n// read process.argv.slice(2); every flag, default, output line and exit code is as the contract writes it\nexport async function main(argv: string[]): Promise<number> {\n\t// validate the arguments: on a bad one, console.error the contract message and return its exit code\n\t// do the work, console.log the contract output, return 0\n\treturn 0;\n}\n\nif (import.meta.main) process.exit(await main(process.argv.slice(2)));',
	config:
		'// imports from the dependencies\n// one exported constant per contract output, with every key and value exactly as the contract writes it\nexport const name = {\n\t// key: value\n} as const;',
	style:
		"/* What these rules style, in a sentence or two from the contract. */\n/* @import './part.css'; one line per stylesheet the contract says this one collects, before any rule */\n.name {\n\t/* one rule per selector the contract names, with its exact class, attribute and state selectors */\n\t/* every colour, space, size, radius and border is a shared token: var(--hx-...), never a literal */\n}\n@media (max-width: /* the width the contract names */) {\n\t/* only when the contract names a width: the rules that change at it */\n}",
	migration:
		'-- the file name without .sql\n-- one statement per table, column and index the contract names, in the order they depend on each other, with the exact names, types and constraints\nCREATE TABLE IF NOT EXISTS table_name (\n\tcolumn_name TEXT NOT NULL, -- every column, with its type and constraints\n\tPRIMARY KEY (column_name)\n);\nCREATE INDEX IF NOT EXISTS table_name_by_column ON table_name (column_name);\n\n-- Rollback: run the following statements in order.\n-- one commented statement that undoes each statement above, the last one first'
} as const;

export type TemplateName = keyof typeof templates;

/** Module kinds (second part of a unit id) whose plain code files are not plain functions. */
const byKind: Record<string, TemplateName> = {
	service: 'class',
	adapter: 'class',
	controller: 'class',
	repository: 'class',
	store: 'store',
	endpoint: 'endpoint',
	script: 'script',
	entry: 'script',
	config: 'config',
	style: 'style',
	migration: 'migration'
};
/** Templates that are not TypeScript: a script file of such a unit is still written as a function. */
const notScript: ReadonlySet<TemplateName> = new Set(['style', 'migration']);

/**
 * The file decides first (types, error class, page, component, handler, store, stylesheet, SQL
 * migration); then the module kind.
 */
export function templateFor(file: string, unit = ''): TemplateName {
	const name = file.split('/').at(-1) ?? file;
	if (name.endsWith('.types.ts')) return 'types';
	if (/Error\.ts$/.test(name)) return 'error';
	if (/^\+(page|layout)\.svelte$/.test(name)) return 'page';
	if (name.endsWith('.svelte')) return 'component';
	if (/^\+server\.[jt]s$/.test(name)) return 'endpoint';
	if (/\.svelte\.[jt]s$/.test(name)) return 'store';
	if (name.endsWith('.css')) return 'style';
	if (name.endsWith('.sql')) return 'migration';
	const kind = byKind[unit.split('.')[1] ?? ''] ?? 'function';
	return notScript.has(kind) && /\.[cm]?[jt]sx?$/.test(name) ? 'function' : kind;
}
