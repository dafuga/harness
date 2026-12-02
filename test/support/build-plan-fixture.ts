import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
export const artboard = 'designs/example/Example.html';
export const page = 'reports.component.example-page';
export const row = 'reports.component.example-row';
const dataId = 'reports.module.example-data';
export const caller = 'reports.component.example-list';
async function cardManifest() {
	return JSON.parse(
		await readFile(
			new URL(
				'../../specification/units/reports.component.explorer-ui-explorer-kit-card.json',
				import.meta.url
			),
			'utf8'
		)
	);
}

export async function seedPage(root: string) {
	const registry = join(root, 'specification/units');
	await mkdir(registry, { recursive: true });
	const template = await cardManifest();
	for (const [id, name, edges] of [
		[page, 'ExamplePage', [row]],
		[row, 'Row', [dataId]],
		[dataId, 'ExampleData', []],
		[caller, 'List', [page]]
	] as const) {
		const manifest = {
			...template,
			id,
			title: name,
			kind: id === dataId ? 'module' : 'component',
			preview: id === dataId ? undefined : template.preview,
			owns: { source: ['src/components/' + name + '.svelte'], symbols: [name] },
			dependencies: edges.map((unit) => ({ unit, via: 'import', origin: 'derived' }))
		};
		await writeFile(join(registry, id + '.json'), JSON.stringify(manifest));
	}
}

/** Tool-free provider transcript for the CLI test; the visible name comes from the actual artboard. */
export async function writeModelFixture(root: string) {
	const bin = join(root, 'fixture-bin');
	await mkdir(bin, { recursive: true });
	await writeFile(
		join(bin, 'claude'),
		`#!/usr/bin/env bun
const prompt=await Bun.stdin.text();
const line=prefix=>JSON.parse(prompt.split('\\n').find(l=>l.startsWith(prefix)).split(': ').slice(1).join(': '));
const list=line('Component catalog:');
const elements=line('Design nodes');
const label=elements.find(n=>n.tag==='button')?.label;
if(!label || prompt.includes('HAND_AUTHORED_CANARY')) process.exit(3);
const model=process.argv[process.argv.indexOf('--model')+1];
console.log(JSON.stringify({type:'system',subtype:'init',model}));
const parts=[{name:'Example page',node:0,existing:String(list.find(a=>a[1]==='ExamplePage')[0]),role:'page',status:'adapt',change:'Show available action.',uses:[label]},
{name:label,node:1,existing:'',role:'shared',status:'build',change:'Activate the displayed action.',uses:[]}];
console.log(JSON.stringify({type:'result',structured_output:{parts,data:[]},total_cost_usd:0,modelUsage:{[model]:{}}}));
`,
		{ mode: 0o755 }
	);
	return { PATH: bin + ':' + process.env.PATH };
}

export async function seedArtboard(root: string, label: string) {
	await mkdir(join(root, 'designs/example'), { recursive: true });
	await writeFile(
		join(root, 'designs/example/canvas.json'),
		JSON.stringify({ artboards: [{ file: 'Example.html', title: 'Example (web)' }] })
	);
	await writeFile(join(root, artboard), '<main><button>' + label + '</button></main>');
}
