import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { repeatedParts } from './build-plan-repeated-parts';
import * as clipped from './build-plan-clipped-parts';
export const artboard = 'designs/example/Example.html';
/** The shared parts of the example page, in the order the first model lists them. */
export const sharedParts = [
	'Send button',
	'Page title',
	'Unread count',
	'Message actions component',
	'Draft list',
	'Send progress bar',
	'Draft card',
	'Draft tag',
	'Draft chip',
	'Panel frame',
	'Drafts block',
	'Trimmed card',
	'Detailed card',
	'Status badge',
	'Section heading',
	...clipped.clippedNames
];
export async function seedArtboard(root: string) {
	const dir = join(root, 'designs/example');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(root, artboard),
		'<meta name="artboard-size" content="400x484"><main style="width:240px;height:180px;border:2px solid black"><header style="display:flex;gap:8px;margin:8px"><h1 style="margin:0;font-size:16px"><a>Mail /</a> Inbox</h1><button data-unit="SOURCE_CANARY">Send</button></header><p style="margin:4px 8px">Unread <span>7</span></p><div aria-label="Empty sample" style="width:60px;height:20px"></div><nav style="font-size:6px;margin:0 8px"><i>m01</i> <i>m02</i> <i>m03</i> <i>m04</i> <i>m05</i> <i>m06</i> <i>m07</i> <i>m08</i> <i>m09</i> <i>m10</i> <i>m11</i> <i>m12</i> <i>m13</i> <i>m14</i> <i>m15</i> <i>m16</i></nav><section style="margin:4px 8px;font-size:8px"><h2 style="margin:0 0 3px;font-size:8px;line-height:6px">Drafts</h2><input placeholder="Add a draft" style="width:80px;height:10px;font-size:6px"><ol style="margin:0">Draft one</ol><div aria-label="Send progress" style="width:60px;height:8px;background:#ddd"><div style="width:20px;height:8px;background:green"></div></div><small>1 of 3 sent</small></section><aside style="position:absolute;left:300px;top:150px;width:60px;border:1px solid black;font-size:6px"><a aria-label="Open draft card" style="display:block;height:10px">Card</a></aside><em style="position:absolute;left:300px;width:50px;height:10px;padding:2px 4px;font-size:8px;line-height:10px;top:60px;background:#def"><svg width="6" height="6"></svg>Tagged</em><strong style="position:absolute;left:300px;width:50px;height:10px;padding:2px 4px;font-size:8px;line-height:10px;top:90px;border:1px solid #999"><svg width="6" height="6"></svg><b>Chipped</b></strong><div aria-label="Panel wrapper" style="position:absolute;left:300px;top:180px;width:60px;font-size:6px"><p aria-label="First panel" style="margin:0 0 4px;height:10px;border:1px solid black">One</p><p aria-label="Second panel" style="margin:0;height:10px;border:1px solid black">Two</p></div><article aria-label="Trimmed card" style="position:absolute;left:300px;top:20px;width:60px;height:14px;overflow:hidden;border:1px solid black;font-size:6px;line-height:10px"><u style="display:block">Kept</u><span style="display:block">Late</span></article><ul aria-label="Note list" style="position:absolute;left:300px;top:215px;width:60px;margin:0;padding:0;font-size:6px;line-height:8px;list-style:none"><li>N1</li><li>N2</li><li>N3</li></ul><svg aria-label="Detailed card" width="280" height="160" style="position:absolute;left:8px;top:250px"><filter id="grain"><feTurbulence baseFrequency="0.9" numOctaves="2"/></filter><rect width="280" height="160" filter="url(#grain)"/></svg>' +
			repeatedParts +
			clipped.clippedParts +
			'</main>'
	);
	await writeFile(
		join(dir, 'ButtonStates.html'),
		'<meta name="artboard-size" content="100x80"><p>Covered note</p><div role="dialog" aria-label="Send dialog" style="position:absolute;left:0;top:0;width:100px;height:80px;background:white"><button>Send</button></div>'
	);
	await writeFile(
		join(dir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			title: 'Example canvas',
			artboards: [
				{ file: 'Example.html', title: 'Example screen' },
				{ file: 'ButtonStates.html', title: 'Action button: available states' },
				...noteScreens.map((file) => ({ file, title: file.replace('.html', ' screen') }))
			]
		})
	);
	for (const file of noteScreens)
		await writeFile(join(dir, file), '<meta name="artboard-size" content="100x80"><p>Note</p>');
}
/** One screen drawn per platform, with the platform word inside the file name. */
export const noteScreens = [
	'ExampleDesktopNote.html',
	'ExamplePhoneNote.html',
	'ExampleMacroNote.html'
];
/** A second approved page of the same canvas and review, pinned to its web screen. */
export async function seedNoteApproval(root: string, git: (...args: string[]) => string) {
	const [web, phone] = noteScreens.map((file) => 'designs/example/' + file);
	const revision = git('rev-parse', 'HEAD'),
		blob = git('rev-parse', 'HEAD:' + web);
	await writeFile(
		join(root, 'specification/features/planned/example-note.md'),
		[
			'---',
			'buildTarget: ExampleNotePage',
			'buildKind: page',
			'designCanvas: example',
			'approvalItem: fixture',
			'designRevision: ' + revision,
			'---',
			'| File | Description | Git blob |',
			'| --- | --- | --- |',
			'| ' + noteScreens[0] + ' | Page | ' + blob + ' |',
			''
		].join('\n')
	);
	git('add', 'specification');
	git('commit', '-qm', 'approved design requests');
	return [web, phone];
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
/** Stands in for the model CLI: answers each plan step from its prompt text and flag files beside it. */
const pretendClaude = `#!/usr/bin/env bun
const raw=await Bun.stdin.text(),msg=raw.trimStart().startsWith('{')?JSON.parse(raw).message.content:[{text:raw}];
const prompt=msg[0].text,images=msg.slice(1),model=process.argv[process.argv.indexOf('--model')+1];
if(/SOURCE_CANARY|designs\\/|Example\\.html|specification\\/|\\.svelte/.test(prompt)||images.some(i=>i.type!=='image'||i.source.media_type!=='image/jpeg'))process.exit(3);
if(images.length && !prompt.startsWith('Inspect each crop'))process.exit(4);const stall=import.meta.dir+'/stall.js';if(await Bun.file(stall).exists())await(await import(stall)).default(prompt);
let output;
if(prompt.startsWith('Step 1.')&&prompt.includes('Empty sample')){
 output={data:[{name:'Message delivery',description:'Send a message.',usedBy:['Message actions']}]};
}else if(prompt.startsWith('Step 2.')&&prompt.includes('Message delivery')){
 output={sections:[{name:'Message actions',description:'Actions for this message.'},{name:'First panel',description:'The first panel.'},{name:'Second panel',description:'The second panel.'},{name:'Drafts heading',description:'The Drafts heading.'},{name:'Draft field',description:'The field that adds a draft.'},{name:'Note list',description:'Three notes: N1, N2 and N3.'}]};
}else if(prompt.startsWith('Step 3.')&&prompt.includes('Message actions')&&prompt.includes('Action button')){
  // Bookkeeping slips that code settles without another model: letter case, a self reference, a missing sheet, a section's name.
 output={components:[{name:'Send button',description:'Send the message.',usedBy:['Message actions'],decision:'reuse',library:'action button'},{name:'Page title',description:'The page heading.',usedBy:['message actions','Page title'],decision:'new',library:''},{name:'Unread count',description:'How many messages are unread.',usedBy:['Missing part'],decision:'adapt',library:''},{name:'Message actions',description:'The strip of actions as a reusable part.',usedBy:['Message actions'],decision:'new',library:''},{name:'Draft list',description:'The Drafts heading and its rows.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Send progress bar',description:'How many drafts are sent: 1 of 3 sent.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Draft card',description:'One draft as a bordered card.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Draft tag',description:'A tag with an icon.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Draft chip',description:'A chip with an icon.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Panel frame',description:'The bordered box of a panel.',usedBy:['First panel'],decision:'new',library:''},{name:'Drafts block',description:'The drafts with their heading and field.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Trimmed card',description:'A card that hides what overflows it.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Detailed card',description:'A card of fine grain.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Status badge',description:'A small status label.',usedBy:['ExamplePage'],decision:'new',library:''},{name:'Section heading',description:'The heading that opens a block.',usedBy:['ExamplePage'],decision:'new',library:''}${clipped.clippedComponents}]};
}else if(prompt.startsWith('Select rendered elements')){
 const lines=prompt.split('\\n'),rows=JSON.parse(lines.find(s=>s.startsWith('Parts: ')).slice(7));
 // Without a row for the title text alone, the pretend model can only pick the whole heading again.
 const id=tag=>(lines.find(s=>s.includes('|'+tag+'|'))??lines.find(s=>s.includes('|h1|'))).split('|')[0],again=r=>r.failed.length>0;
 const has=name=>Bun.file(import.meta.dir+'/'+name).exists(),grow=await has('grow-retry');
 const title=r=>grow||model.includes('sonnet')?'main':r.failed.some(f=>f.includes('breadcrumb'))?'text':'h1';
 const pick={'Send button':r=>again(r)?'button':'Empty sample','Page title':r=>again(r)?title(r):'header','Unread count':r=>again(r)?'p':model.includes('haiku')&&!prompt.includes('Unread count slices through')?['h1','span']:'span'};
 const meter=lines.find(s=>s.includes('|Send progress|')).split('|')[0];
 // A list whose add field lies between its heading and rows needs its pieces cut apart, when the command allows it.
 pick['Draft list']=r=>r.failed.some(f=>f.includes('Add a draft'))&&prompt.includes('set separate to true')?{tags:['h2','ol'],separate:true}:['h2','ol'];
 // A meter rejected for lacking its caption is picked again with the caption. At first the pretend model picks only its fill.
 const fill=lines.find(s=>s.split('|')[1]===meter).split('|')[0];
 pick['Send progress bar']=r=>r.failed.some(f=>f.includes('caption'))?{ids:[meter,id('small')]}:{ids:[fill]};
 // A card whose border is drawn by the wrapper around its link: the pretend model picks the link inside.
 pick['Draft card']=()=>({ids:[lines.find(s=>s.includes('|Open draft card|')).split('|')[0]]});
 // A pill of an icon and a label: the pretend model picks the label text alone, loose or in its own element.
 pick['Draft tag']=()=>({ids:[lines.find(s=>s.includes('|text|||Tagged|')).split('|')[0]]});
 pick['Draft chip']=()=>'b';
 // Two page sections in a bare wrapper: the pretend model picks the wrapper as the frame until the command refuses it.
 const labelled=text=>({ids:[lines.find(s=>s.includes('|'+text+'|')).split('|')[0]]});
 pick['First panel']=()=>labelled('First panel');pick['Second panel']=()=>labelled('Second panel');
 // Two small sections nested in the page's one large section: the bare block around them is a fair pick.
 pick['Drafts heading']=()=>'h2';pick['Draft field']=()=>'input';pick['Drafts block']=()=>'section';
 pick['Panel frame']=()=>labelled(prompt.includes('holds whole sections')?'First panel':'Panel wrapper');
 // A card that hides its own overflow: the pretend model picks the card, and once that is refused or rejected only its first line.
 pick['Trimmed card']=r=>again(r)||prompt.includes('Trimmed card slices')?'u':labelled('Trimmed card');
 pick['Detailed card']=()=>labelled('Detailed card');
 // A part drawn in several places: the pretend model lists every one of them as separate pieces.
 const every=label=>({ids:lines.filter(s=>s.includes('|'+label+'|')).map(s=>s.split('|')[0]),separate:true});
 pick['Status badge']=()=>every('Status badge');pick['Section heading']=()=>every('Section heading');${clipped.clippedPicks}
 // A page section of three like notes: the pretend model picks one note until the reviewer rejects that.
 pick['Note list']=r=>again(r)?labelled('Note list'):'li';
 const item=(r,p)=>({name:r.name,ids:p.ids??[p.tags??p].flat().map(id),...(p.separate?{separate:true}:{})});
 output={items:rows.map(r=>item(r,pick[r.name]?.(r)??'main'))};
 if(await has('omit-selection')&&rows.some(r=>r.failed.length>1))output={items:[]};
}else if(prompt.startsWith('Inspect each crop')&&images.length){
 const rows=JSON.parse(prompt.split('\\n').find(s=>s.startsWith('Rows: ')).slice(6));
 const flag=name=>Bun.file(import.meta.dir+'/'+name).exists(),wrong=await flag('reject-visual'),crowded=await flag('reject-extra');
 // reject-ladder: the Send button is rejected the first four times it is judged, which is one whole model ladder.
 const tries=import.meta.dir+'/send-checks',ladder=await flag('reject-ladder')&&rows.some(r=>r.name==='Send button');
 const seen=ladder?Number(await Bun.file(tries).text().catch(()=>0))+1:0,forced=ladder&&seen<=4;
 if(ladder)await Bun.write(tries,String(seen));
 // The pretend reviewer sees neighbouring content only when the command lists what each crop holds.
 const judge=r=>{
  const inside=r.contains??[],beside=(...tags)=>inside.some(c=>tags.includes(c.split(':')[0]));
  if(inside.some(c=>/ more/.test(c)))return['clipped','Reads a note about more items as content past the crop edge'];
  if(r.name==='Send button'&&(wrong||forced))return['unrelated','Wrong pictured control'];
  if(r.name==='Page title'&&(crowded||beside('button')))return['extra','Also shows the Send button'];
  if(r.name==='Page title'&&beside('a'))return['extra','Also shows the Mail breadcrumb'];
  if(r.name==='Draft list'&&beside('input'))return['extra','Also shows the Add a draft field'];
  if(r.name==='Send progress bar'&&!/complete without the count or caption/.test(prompt)&&!beside('small')&&model.includes('haiku'))return['clipped','Missing its 1 of 3 sent caption'];
  if(r.name==='Send progress bar'&&beside('small')&&/complete without/.test(prompt))return['extra','Also shows the 1 of 3 sent caption'];
  if(r.name==='Trimmed card'&&beside('span')&&!(r.clippedByDesign?.length&&r.holdsWhole?.length&&/how the design draws it/.test(prompt)))return['clipped','Its last line runs off the bottom edge'];
  if(r.name==='Note list'&&r.section&&r.likeLeftOut===2&&/answer clipped/.test(prompt))return['clipped','Shows one note of three'];
  if(r.name==='Unread count'&&beside('p'))return['extra','Also shows the Unread label'];
  if(r.name==='Unread count'&&!/bare number/.test(prompt)&&model.includes('haiku'))return['unrelated','No styled chip or heading'];
  return['none',wrong?'Wrong pictured control':'Visible requested design content'];
 };
 output={items:rows.map(r=>{const[problem,reason]=judge(r);return r.contains?{name:r.name,problem,reason}:{name:r.name,ok:problem==='none',reason};})};
 if(await flag('omit-verdict')&&rows.some(r=>r.name==='Page title'&&r.contains?.join()==='text: Inbox'))output={items:[]};
}else{
 // Steps a longer plan adds are answered by a module the fixture writes beside this script.
 const more=import.meta.dir+'/more-steps.js';
 if(!(await Bun.file(more).exists()))process.exit(4);
 output=await(await import(more)).default(prompt,model);
}
if(await Bun.file(import.meta.dir+'/retry-shared').exists() && prompt.startsWith('Step 3.') && model.includes('haiku'))output.components[0].decision='unsure';
console.log(JSON.stringify({type:'system',subtype:'init',model}));
console.log(JSON.stringify({type:'result',structured_output:output,total_cost_usd:0,modelUsage:{[model]:{}}}));`;
async function providerFixtures(root: string, tracker: unknown) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'tracker'),
		'#!/usr/bin/env bun\nconsole.log(' + JSON.stringify(JSON.stringify(tracker)) + ');\n',
		{ mode: 0o755 }
	);
	await writeFile(join(dir, 'claude'), pretendClaude, { mode: 0o755 });
	const modelTable = join(root, 'fixture-models.md');
	await writeFile(
		modelTable,
		'## PLAN STEPS\nModel steps use claude-haiku-5-5 then claude-sonnet-5-5 then claude-opus-5-5.\n## Task-type rules\n| Design | Claude Fable 5.2 (`claude-fable-5-2`), high |\n'
	);
	return { PATH: dir + ':' + process.env.PATH, HARNESS_MODEL_STATUS_FILE: modelTable };
}
