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
const raw=await Bun.stdin.text();
const blocks=raw.startsWith('{')?JSON.parse(raw).message.content:[];
const prompt=blocks[0]?.text??raw;
const line=prefix=>JSON.parse(prompt.split('\\n').find(l=>l.startsWith(prefix)).split(': ').slice(1).join(': '));
const model=process.argv[process.argv.indexOf('--model')+1];
if(prompt.includes('HAND_AUTHORED_CANARY'))process.exit(3);
let output;
if(prompt.startsWith('Step 1.')){
 if(blocks.length)process.exit(4);
 output={data:line('Data catalog:').map(([i,name])=>({unit:String(i),name,description:'Data used by the example page.',status:'reuse',usedBy:['Example page']}))};
}else{
 const elements=line('Design nodes');
 const list=line('Component catalog:');
 const label=elements.find(n=>n.tag==='button')?.label;
 if(!label || !line('Step 1 result:').data.length || blocks.slice(1).some(b=>!['image/png','image/jpeg'].includes(b.source.media_type)||!Buffer.from(b.source.data,'base64').length))process.exit(5);
 if(prompt.startsWith('Step 2.')){
  if(blocks.length!==2)process.exit(6);
  output={parts:[{name:'Example page',node:0,existing:String(list.find(a=>a[1]==='ExamplePage')[0]),role:'page',status:'adapt',change:'Show available action.',uses:['Actions section']},
  {name:'Actions section',node:1,existing:'',role:'section',status:'build',change:'Group available actions.',uses:[]}]};
 }else{
  if(line('Step 2 result:').parts.length!==2 || blocks.length!==3 || line('Crop order:').length!==2)process.exit(7);
  output={parts:[{name:label,node:elements.find(n=>n.tag==='button').i,existing:'',role:'shared',status:'build',change:'Activate the displayed action.',parents:['Actions section']}]};
 }
}
console.log(JSON.stringify({type:'system',subtype:'init',model}));
console.log(JSON.stringify({type:'result',structured_output:output,total_cost_usd:0,modelUsage:{[model]:{}}}));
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
	await writeFile(
		join(root, artboard),
		'<main><section><button>' + label + '</button></section></main>'
	);
}
