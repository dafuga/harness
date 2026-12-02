import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
export const artboard = 'designs/example/Example.html';
export async function seedArtboard(root: string) {
	const dir = join(root, 'designs/example');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(root, artboard),
		'<meta name="artboard-size" content="400x200"><main style="width:200px;height:100px;border:2px solid black"><button style="margin:8px" data-unit="SOURCE_CANARY">Send</button><div aria-label="Empty sample" style="width:60px;height:20px"></div></main>'
	);
	await writeFile(
		join(dir, 'ButtonStates.html'),
		'<meta name="artboard-size" content="100x80"><button>Send</button>'
	);
	await writeFile(
		join(dir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			title: 'Example canvas',
			artboards: [
				{ file: 'Example.html', title: 'Example screen' },
				{ file: 'ButtonStates.html', title: 'Action button: available states' }
			]
		})
	);
}
export async function seedApproval(root: string, revision: string, blob: string) {
	const dir = join(root, 'specification/features/planned');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'example.md'),
		[
			'---',
			'buildTarget: ExamplePage',
			'buildKind: page',
			'designCanvas: example',
			'approvalItem: fixture',
			'designRevision: ' + revision,
			'---',
			'SOURCE_CANARY',
			'| File | Description | Git blob |',
			'| --- | --- | --- |',
			'| Example.html | Page | ' + blob + ' |',
			''
		].join('\n')
	);
	const url = 'https://github.com/dafuga/harness/tree/' + revision + '/designs/example';
	const artifact = { links: [{ url }] },
		hash = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	const tracker = {
		id: 'fixture',
		resolved: true,
		needs_daniel: false,
		answered_by: 'Daniel',
		answer: 'Approve',
		question: 'Review the design (' + hash + ')?',
		attachments: [{ kind: 'design', url }],
		planning: { artifacts: { design: artifact } }
	};
	return await providerFixtures(root, tracker);
}
async function providerFixtures(root: string, tracker: unknown) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'tracker'),
		'#!/usr/bin/env bun\nconsole.log(' + JSON.stringify(JSON.stringify(tracker)) + ');\n',
		{ mode: 0o755 }
	);
	await writeFile(
		join(dir, 'claude'),
		`#!/usr/bin/env bun
const raw=await Bun.stdin.text(),msg=raw.trimStart().startsWith('{')?JSON.parse(raw).message.content:[{text:raw}];
const prompt=msg[0].text,images=msg.slice(1),model=process.argv[process.argv.indexOf('--model')+1];
if(/SOURCE_CANARY|designs\\/|Example\\.html|specification\\/|\\.svelte/.test(prompt)||images.some(i=>i.type!=='image'||i.source.media_type!=='image/jpeg'))process.exit(3);
if(images.length && !prompt.startsWith('Inspect each crop'))process.exit(4);
let output;
if(prompt.startsWith('Step 1.')&&prompt.includes('Empty sample')){
 output={data:[{name:'Message delivery',description:'Send a message.',usedBy:['Message actions']}]};
}else if(prompt.startsWith('Step 2.')&&prompt.includes('Message delivery')){
 output={sections:[{name:'Message actions',description:'Actions for this message.'}]};
}else if(prompt.startsWith('Step 3.')&&prompt.includes('Message actions')&&prompt.includes('Action button')){
 output={components:[{name:'Send button',description:'Send the message.',usedBy:['Message actions'],decision:'reuse',library:'Action button'}]};
}else if(prompt.startsWith('Select rendered elements')){
 const lines=prompt.split('\\n'),rows=JSON.parse(lines.find(s=>s.startsWith('Parts: ')).slice(7));
 const id=tag=>lines.find(s=>s.includes('|'+tag+'|')).split('|')[0];
 output={items:rows.map(r=>({name:r.name,ids:[id(r.name==='Send button'?(r.failed.length?'button':'Empty sample'):'main')]}))};
}else if(prompt.startsWith('Inspect each crop')&&images.length){
 const rows=JSON.parse(prompt.split('\\n').find(s=>s.startsWith('Rows: ')).slice(6));
 const reject=await Bun.file(import.meta.dir+'/reject-visual').exists();
 output={items:rows.map(r=>({name:r.name,ok:!(reject && r.name==='Send button'),reason:reject?'Wrong pictured control':'Visible requested design content'}))};
}else process.exit(4);
if(await Bun.file(import.meta.dir+'/retry-shared').exists() && prompt.startsWith('Step 3.') && model.includes('haiku'))output.components[0].decision='new';
console.log(JSON.stringify({type:'system',subtype:'init',model}));
console.log(JSON.stringify({type:'result',structured_output:output,total_cost_usd:0,modelUsage:{[model]:{}}}));`,
		{ mode: 0o755 }
	);
	const modelTable = join(root, 'fixture-models.md');
	await writeFile(
		modelTable,
		'## PLAN STEPS\nModel steps use claude-haiku-5-5 then claude-sonnet-5-5 then claude-opus-5-5.\n## Task-type rules\n| Design | Claude Fable 5.2 (`claude-fable-5-2`), high |\n'
	);
	return { PATH: dir + ':' + process.env.PATH, HARNESS_MODEL_STATUS_FILE: modelTable };
}
