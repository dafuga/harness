import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { chartProvider } from './design-chart-fixture';
import { dialogProvider } from './design-dialog-fixture';
import { exampleProvider } from './design-example-fixture';
import { reviewProvider } from './design-review-fixture';

const crcTable = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function chunk(type: string, data: Buffer) {
	const body = Buffer.concat([Buffer.from(type), data]);
	let crc = 0xffffffff;
	for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
	return out;
}

/**
 * A PNG of a real size, standing in for a reference picture a person approved: a light grey page
 * with one blue card from 10% to 60% of its width and 20% to 50% of its height. Other colours
 * stand in for the old screen a new design replaces.
 */
export function referencePng(
	width: number,
	height: number,
	[paper, card]: number[][] = [
		[0xee, 0xee, 0xee],
		[200, 220, 250]
	]
) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 2, 0, 0, 0], 8);
	// Each row is a filter byte of zero and then its pixels in the page colour.
	const plain = Buffer.from([0, ...Array.from({ length: width }, () => paper).flat()]);
	const rows = Buffer.alloc(plain.length * height);
	for (let row = 0; row < height; row++) {
		const at = row * plain.length;
		plain.copy(rows, at);
		if (row < Math.floor(height * 0.2) || row >= Math.floor(height * 0.5)) continue;
		for (let x = Math.floor(width * 0.1); x < Math.floor(width * 0.6); x++)
			rows.set(card, at + 1 + x * 3);
	}
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(rows)),
		chunk('IEND', Buffer.alloc(0))
	]);
}

/**
 * Pictures are told apart by width: a name with Phone is 390x844, any other is 1440x960. A name
 * with Old is the screen as it is today, in a navy and orange look no approved design has.
 */
export async function seedReferences(root: string, names: string[]) {
	await mkdir(join(root, 'refs'), { recursive: true });
	for (const name of names) {
		const [width, height] = name.includes('Phone') ? [390, 844] : [1440, 960];
		const look = name.includes('Old') ? oldLook : undefined;
		await writeFile(join(root, 'refs', name), referencePng(width, height, look));
	}
	return names.map((name) => join('refs', name));
}
const oldLook = [
	[11, 18, 32],
	[250, 140, 20]
];

/** What the fake `claude` does for the pages that have a fixture file of their own. */
const pages = [reviewProvider, dialogProvider, exampleProvider, chartProvider].join('\n');

/**
 * A fake `claude` that draws one artboard per call and logs each call for the test. It fails the
 * way real calls do: Haiku breaks a canvas rule on desktop (a script) and draws the phone wider
 * than its artboard; Sonnet draws the light desktop dark and its phone call ends without a result. It also logs whether the command
 * still has its browser open, because a provider request made after the browser closed in the
 * same process never reaches the provider. For RegionsPage it instead draws what a whole-picture
 * comparison lets through: Haiku fills the desktop card white and puts a phone chip against its
 * label, and Sonnet draws empty boxes where the desktop icons belong and one phone text over
 * another. For SpillPage Sonnet draws a phone caption that runs out of the bottom of its box, and
 * Haiku uses custom properties it never defines: two on the desktop, and one behind a fallback
 * value on the phone. For SlowSpillPage it defines them all and Haiku's phone call never answers:
 * it starts a child, logs both process ids in slow.pids and waits. A long answer only reaches the context meter as
 * partial stream events, so it reports them only when asked for them.
 *
 * Asked to list what a screen holds, it returns a four-item inventory. Asked for an artboard of a
 * width alone (the look comes from style pictures), it draws the inventory on a card placed
 * elsewhere than the style picture's, at a height of its own: Sonnet draws the desktop in the old
 * screen's navy and orange, and Haiku leaves one inventory item off the phone until it is told
 * which item the drawing lacks. Every other slip is repeated however often it is asked. It writes its
 * colours as tokens on :root, except when told that the tool writes the tokens: then it defines
 * none. For TokensPage Sonnet slips instead: on the desktop it gives the primary token another
 * value, and on the phone it writes the button's colours out, as the pilot's Projects page did.
 */
export async function referenceProviders(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'claude'),
		`#!/usr/bin/env bun
import { appendFileSync, writeFileSync } from 'node:fs';import { spawn, spawnSync } from 'node:child_process';
const raw=await Bun.stdin.text();let msg;try{msg=JSON.parse(raw).message.content}catch{msg=[{type:'text',text:raw}]}
const prompt=msg[0].text,images=msg.slice(1),model=process.argv[process.argv.indexOf('--model')+1];
const partial=process.argv.includes('--include-partial-messages');
const size=(/artboard of (\\d+x\\d+)/.exec(prompt)??[])[1],layout=(/Draw the (\\w+) layout/.exec(prompt)??[])[1],wide=(/artboard (\\d+)px wide/.exec(prompt)??[])[1];
const browser=/chrom|headless/i.test(spawnSync('pgrep',['-lP',String(process.ppid)]).stdout.toString());
const items=['Quota for this week','412 of 500 runs used','Resets on Monday','Raise limit'],listing=prompt.startsWith('List what');
const cost=model.includes('haiku')?0.01:model.includes('sonnet')?0.05:0.2;
const answer=(structured_output)=>console.log(JSON.stringify({type:'result',structured_output,total_cost_usd:cost,modelUsage:{[model]:{}}}));
const owned=prompt.includes('The tool writes these design tokens');
const styled=wide?{width:wide,owned,look:prompt.includes('look only'),closely:prompt.includes('Match them closely'),inventory:items.every(t=>prompt.includes(t))}:{};
if(!prompt.startsWith('Review the rendered '))appendFileSync(import.meta.dir+'/calls.log',JSON.stringify({model,layout:listing?'content':layout,size,partial,browser,images:images.map(i=>i.source.media_type),page:prompt.includes('ExamplePage'),tokens:prompt.includes('--fixture-token'),feedback:prompt.includes('Correct the measured validation failure'),source:prompt.includes('quota-source-marker'),examples:prompt.includes('example value'),...styled})+'\\n');
console.log(JSON.stringify({type:'system',subtype:'init',model}));
if(partial)console.log(JSON.stringify({type:'stream_event',event:{type:'message_start',message:{id:'m1',usage:{input_tokens:9000,output_tokens:1}}}}));
const on=(l,m)=>layout===l&&model.includes(m);
${pages}
if(prompt.includes('SlowSpillPage')&&on('phone','haiku')){writeFileSync(import.meta.dir+'/slow.pids',process.pid+' '+spawn('sleep',['600'],{stdio:'ignore'}).pid);await Bun.sleep(600000)}
if(listing){answer({purpose:'Shows how much of the weekly quota is used.',items:items.map((text,i)=>({kind:i===3?'action':i?'text':'heading',text}))});process.exit(0)}
if(wide){
const slips=prompt.includes('TokensPage'),old=!slips&&on('desktop','sonnet'),shown=!slips&&on('phone','haiku')&&!prompt.includes('lacks 1 of 4 content items: "Resets on Monday"')?items.filter(t=>!t.startsWith('Resets')):items;
const own=':root{--ink:#111;--paper:'+(old?'rgb(11,18,32)':'#eeeeee')+';--card:'+(old?'rgb(250,140,20)':'rgb(200,220,250)')+';--primary:#f3c33b}:root[data-theme="dark"]{--ink:#eee}';
const tokens=!owned?own:slips&&on('desktop','sonnet')?':root{--primary:#755200}':'',button=slips&&on('phone','sonnet')?'#755200;color:white':'var(--primary)';
const html='<!doctype html><html><head><meta name="artboard-size" content="'+wide+'x'+(layout==='desktop'?1100:900)+'"><style>'+tokens+'body{background:var(--paper);color:var(--ink)}.card{position:absolute;box-sizing:border-box;left:45%;top:60%;width:50%;padding:24px;background:var(--card)}button{border:0;background:'+button+'}</style></head><body><div class="card">'+shown.map((t,i)=>i===3?'<button>'+t+'</button>':'<p>'+t+'</p>').join('')+'</div></body></html>';
answer({title:'Quota: '+layout,html});process.exit(0)}
const spill=prompt.includes('SpillPage'),regions=prompt.includes('RegionsPage')||spill;
if(!regions&&on('phone','sonnet'))process.exit(1);
const label=layout==='desktop'?'Desktop':'Phone';
// The pilot's sign-in phone: tokens used but never defined, one hidden behind a serif fallback.
const unset=!spill||prompt.includes('SlowSpillPage')?'':on('desktop','haiku')?';border-radius:var(--hx-radius);padding:var(--hx-space-16)':on('phone','haiku')?';font-family:var(--hx-font-family-body,serif)':'';
let body='<h1 style="color:var(--ink)'+unset+'">'+label+'</h1><p>An example page drawn from its approved reference picture.</p>';
if(!regions&&on('desktop','haiku'))body+='<script>1</script>';
if(!regions&&on('phone','haiku'))body+='<div style="width:900px">A row that is far too wide</div>';
body+='<div style="position:absolute;left:10%;top:20%;width:50%;height:30%;background:'+(!spill&&regions&&on('desktop','haiku')?'#ffffff':'rgb(200,220,250)')+'"></div>';
if(spill&&on('phone','sonnet'))body+='<div style="border:1px solid #111;width:200px;height:20px"><p style="margin:0;padding-top:12px">Caption cut by its box</p></div>';
if(!spill&&regions&&on('desktop','sonnet'))body+='<i class="box"></i><i class="box"></i><i class="box"></i>';
if(!spill&&regions&&on('phone','haiku'))body+='<p><span style="background:#fdd;padding:2px 6px">Needs you</span><span>Delta</span></p>';
if(!spill&&regions&&on('phone','sonnet'))body+='<div style="position:relative;height:24px"><span style="position:absolute;left:0;top:0">First row of text</span><span style="position:absolute;left:30px;top:6px">Second row over it</span></div>';
const paper=!regions&&on('desktop','sonnet')?'#0b1220':'#eeeeee';
const html='<!doctype html><html><head><meta name="artboard-size" content="'+size+'"><style>:root{--ink:#111;--paper:'+paper+'}:root[data-theme="dark"]{--ink:#eee}body{background:var(--paper)}.box{display:inline-block;width:16px;height:16px;border:2px solid var(--ink);border-radius:4px}</style></head><body>'+body+'</body></html>';
answer({title:'Example: '+layout,html});`,
		{ mode: 0o755 }
	);
	await mkdir(join(root, 'packages/reports/src/lib/styles'), { recursive: true });
	await writeFile(
		join(root, 'packages/reports/src/lib/styles/app-tokens.css'),
		':root { --fixture-token: #123456; }\n'
	);
	return { PATH: dir + ':' + process.env.PATH };
}
