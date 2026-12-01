import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { dependencyContext } from '../scripts/contract-pipeline/stepContext';
import { exportedOutline } from '../scripts/contract-pipeline/stepOutline';

const directories: string[] = [];
afterEach(() => {
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

function checkout(files: Record<string, string>): string {
	const cwd = mkdtempSync(join(tmpdir(), 'step-context-'));
	directories.push(cwd);
	for (const [name, text] of Object.entries(files)) {
		mkdirSync(dirname(join(cwd, name)), { recursive: true });
		writeFileSync(join(cwd, name), text);
	}
	return cwd;
}

const view = [
	'<script lang="ts">',
	"\timport Notice from '$shared/Notice.svelte';",
	"\timport type { Shape } from './View.types';",
	"\timport type { Item } from './models/Item.types';",
	"\timport { count } from '$lib/store';",
	"\timport { page } from '$app/state';",
	"\timport { sum } from 'lodash';",
	"\timport { helper } from './helper';",
	"\timport { gone } from '$shared/Missing.svelte';",
	'</script>'
].join('\n');

test('type imports and the package’s own aliases are followed; a withheld file never is', () => {
	const cwd = checkout({
		'packages/app/svelte.config.js':
			"export default { kit: { alias: { $shared: '../kit/src', $app2: './src' } } };",
		'packages/app/src/View.svelte': view,
		'packages/app/src/View.types.ts': 'export type Shape = { secret: true };',
		'packages/app/src/helper.ts':
			"import type { Shape } from './View.types';\nexport const helper = 1;",
		'packages/app/src/models/Item.types.ts': 'export interface Item { id: string }',
		'packages/app/src/lib/store.ts': 'export const count = 2;',
		'packages/kit/src/Notice.svelte': '<p>notice</p>',
		'tsconfig.json': JSON.stringify({
			compilerOptions: { paths: { '$core/*': ['./src/core/*'] } }
		}),
		'src/core/Core.types.ts': 'export type Core = number;',
		'src/Unit.ts':
			"import type { Core } from '$core/Core.types';\nimport { x } from '$shared/Notice.svelte';"
	});
	const source = { name: 'packages/app/src/View.svelte', text: view };
	const withheld = ['packages/app/src/View.svelte', 'packages/app/src/View.types.ts'];
	const context = dependencyContext(cwd, [source], undefined, withheld);
	// The file needed at run time by relative path first, then the others as the source lists them.
	expect(context.files.map((file) => file.name)).toEqual([
		'packages/app/src/helper.ts',
		'packages/kit/src/Notice.svelte',
		'packages/app/src/models/Item.types.ts',
		'packages/app/src/lib/store.ts'
	]);
	expect(context.files[2].text).toBe('export interface Item { id: string }');
	expect(context.omitted).toEqual([]);
	expect(JSON.stringify(context)).not.toContain('secret');
	// Outside a package the root tsconfig paths are the configuration; $shared is no alias there.
	const unit = { name: 'src/Unit.ts', text: "import type { Core } from '$core/Core.types';" };
	expect(dependencyContext(cwd, [unit]).files).toEqual([
		{ name: 'src/core/Core.types.ts', text: 'export type Core = number;' }
	]);
});

const body = Array.from({ length: 60 }, (_, line) => `\tconst step${line} = 'BODY';`).join('\n');
const big = [
	"import { other } from './other';",
	'export interface Options { /** How many. */ limit: number }',
	`export function big(options: Options): number {\n${body}\n\treturn options.limit;\n}`,
	`export class Reader {\n\tprivate cache = 1;\n\tread(name: string): string {\n${body}\n\t\treturn name;\n\t}\n}`,
	`export const pick = (name: string): string => {\n${body}\n\treturn name;\n};`,
	`const hidden = () => {\n${body}\n};`
].join('\n');

test('a file over the size left keeps its exported signatures; one that cannot fit is listed', () => {
	const plain = '// no export here\n' + 'const filler = 1;\n'.repeat(40);
	const cwd = checkout({ 'src/big.ts': big, 'src/other.ts': plain, 'src/third.ts': plain });
	const text = "import { big } from './big';\nimport './x.css';\nimport { third } from './third';";
	const source = { name: 'src/unit.ts', text };
	const context = dependencyContext(cwd, [source], { file: 600, total: 700, depth: 2 });
	expect(context.files.map((file) => file.name)).toEqual(['src/big.ts']);
	const shown = context.files[0].text;
	expect(shown).toContain(
		`[cut for size: the exported signatures of a file of ${big.length} characters, bodies left out]`
	);
	expect(shown).toContain('export interface Options { /** How many. */ limit: number }');
	expect(shown).toContain('export function big(options: Options): number { … }');
	expect(shown).toContain('read(name: string): string { … }');
	expect(shown).toContain('export const pick = (name: string): string => { … }');
	expect(shown).not.toMatch(/BODY|hidden|cache/);
	expect(shown.length).toBeLessThan(600);
	// The total is used up: whole files are left out and named, never cut blind.
	expect(context.omitted).toEqual(['src/third.ts', 'src/other.ts']);
	// Only the limit for one file in the way: the start is shown and the cut is stated.
	const alone = dependencyContext(
		cwd,
		[{ name: 'src/unit.ts', text: "import { o } from './other';" }],
		{
			file: 100,
			total: 5_000,
			depth: 1
		}
	);
	expect(alone.files[0].text).toBe(
		plain.slice(0, 100) + '\n[cut for size: the first 100 characters of the file]'
	);
	expect(alone.omitted).toEqual([]);
});

test('a component is outlined as its declared types and its props', () => {
	const component = [
		'<script lang="ts">',
		"\timport Status from './Status.svelte';",
		'\tinterface Row { id: string }',
		'\tlet { rows = [], onpick }: { rows?: Row[]; onpick?: (id: string) => void } = $props();',
		"\tconst label = $derived(rows.length ? 'Rows' : 'None');",
		'</script>',
		'<ul>{#each rows as row}<li>{row.id}</li>{/each}</ul>'
	].join('\n');
	expect(exportedOutline('src/List.svelte', component)).toBe(
		[
			'interface Row { id: string }',
			'let { rows = [], onpick }: { rows?: Row[]; onpick?: (id: string) => void } = $props();'
		].join('\n')
	);
	expect(exportedOutline('src/Plain.svelte', '<p>plain</p>')).toBeUndefined();
	expect(exportedOutline('src/none.ts', 'const a = 1;')).toBeUndefined();
});
