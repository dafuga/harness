import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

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

/** A plain PNG of a real size, standing in for a reference picture a person approved. */
export function referencePng(width: number, height: number) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 2, 0, 0, 0], 8);
	// Each row is a filter byte of zero and then its light grey pixels.
	const rows = Buffer.alloc((width * 3 + 1) * height, 0xee);
	for (let row = 0; row < height; row++) rows[row * (width * 3 + 1)] = 0;
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(rows)),
		chunk('IEND', Buffer.alloc(0))
	]);
}

/** Pictures are told apart by width: a name with Phone is 390x844, any other is 1440x960. */
export async function seedReferences(root: string, names: string[]) {
	await mkdir(join(root, 'refs'), { recursive: true });
	for (const name of names)
		await writeFile(
			join(root, 'refs', name),
			name.includes('Phone') ? referencePng(390, 844) : referencePng(1440, 960)
		);
	return names.map((name) => join('refs', name));
}

/**
 * A fake `claude` that draws one artboard per call and logs each call for the test. It fails the
 * way real calls do: Haiku breaks a canvas rule on desktop (a script) and draws the phone wider
 * than its artboard; Sonnet draws the light desktop dark and its phone call ends without a result. It also logs whether the command
 * still has its browser open, because a provider request made after the browser closed in the
 * same process never reaches the provider. A long answer only reaches the context meter as
 * partial stream events, so it reports them only when asked for them.
 */
export async function referenceProviders(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'claude'),
		`#!/usr/bin/env bun
import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const msg=JSON.parse(await Bun.stdin.text()).message.content;
const prompt=msg[0].text,images=msg.slice(1),model=process.argv[process.argv.indexOf('--model')+1];
const partial=process.argv.includes('--include-partial-messages');
const size=/artboard of (\\d+x\\d+)/.exec(prompt)[1],layout=/Draw the (\\w+) layout/.exec(prompt)[1];
const browser=/chrom|headless/i.test(spawnSync('pgrep',['-lP',String(process.ppid)]).stdout.toString());
appendFileSync(import.meta.dir+'/calls.log',JSON.stringify({model,layout,size,partial,browser,images:images.map(i=>i.source.media_type),page:prompt.includes('ExamplePage'),tokens:prompt.includes('--fixture-token'),feedback:prompt.includes('Correct the measured validation failure')})+'\\n');
console.log(JSON.stringify({type:'system',subtype:'init',model}));
if(partial)console.log(JSON.stringify({type:'stream_event',event:{type:'message_start',message:{id:'m1',usage:{input_tokens:9000,output_tokens:1}}}}));
if(layout==='phone'&&model.includes('sonnet'))process.exit(1);
const label=layout==='desktop'?'Desktop':'Phone';
let body='<h1 style="color:var(--ink)">'+label+'</h1><p>An example page drawn from its approved reference picture.</p>';
if(layout==='desktop'&&model.includes('haiku'))body+='<script>1</script>';
if(layout==='phone'&&model.includes('haiku'))body+='<div style="width:900px">A row that is far too wide</div>';
const paper=layout==='desktop'&&model.includes('sonnet')?'#0b1220':'#eeeeee';
const html='<!doctype html><html><head><meta name="artboard-size" content="'+size+'"><style>:root{--ink:#111;--paper:'+paper+'}:root[data-theme="dark"]{--ink:#eee}body{background:var(--paper)}</style></head><body>'+body+'</body></html>';
const cost=model.includes('haiku')?0.01:model.includes('sonnet')?0.05:0.2;
console.log(JSON.stringify({type:'result',structured_output:{title:'Example: '+layout,html},total_cost_usd:cost,modelUsage:{[model]:{}}}));`,
		{ mode: 0o755 }
	);
	await mkdir(join(root, 'packages/reports/src/lib/styles'), { recursive: true });
	await writeFile(
		join(root, 'packages/reports/src/lib/styles/app-tokens.css'),
		':root { --fixture-token: #123456; }\n'
	);
	return { PATH: dir + ':' + process.env.PATH };
}
