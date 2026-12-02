import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** A 1x1 PNG standing in for a reference picture a person approved. */
const pixel = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

export async function seedReferences(root: string, names: string[]) {
	await mkdir(join(root, 'refs'), { recursive: true });
	for (const name of names) await writeFile(join(root, 'refs', name), pixel);
	return names.map((name) => join('refs', name));
}

/**
 * A fake `claude` that draws one artboard per call. Haiku breaks a desktop rule (a script), so
 * the command must climb to Sonnet for that layout only; the calls are logged for the test.
 * A long answer only reaches the context meter as partial stream events, so it reports them only
 * when asked for them.
 */
export async function referenceProviders(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'claude'),
		`#!/usr/bin/env bun
import { appendFileSync } from 'node:fs';
const msg=JSON.parse(await Bun.stdin.text()).message.content;
const prompt=msg[0].text,images=msg.slice(1),model=process.argv[process.argv.indexOf('--model')+1];
const partial=process.argv.includes('--include-partial-messages');
appendFileSync(import.meta.dir+'/calls.log',JSON.stringify({model,partial,images:images.map(i=>i.source.media_type),page:prompt.includes('ExamplePage'),tokens:prompt.includes('--fixture-token')})+'\\n');
const board=(size,label)=>'<!doctype html><html><head><meta name="artboard-size" content="'+size+'"><style>:root{--ink:#111}:root[data-theme="dark"]{--ink:#eee}</style></head><body><h1 style="color:var(--ink)">'+label+'</h1></body></html>';
const desktop=prompt.includes('1440x900');
const output=desktop?{title:'Example: desktop',html:board('1440x900','Desktop')}:{title:'Example: phone',html:board('390x844','Phone')};
if(desktop&&model.includes('haiku'))output.html=output.html.replace('</body>','<script>1</script></body>');
console.log(JSON.stringify({type:'system',subtype:'init',model}));
if(partial)console.log(JSON.stringify({type:'stream_event',event:{type:'message_start',message:{id:'m1',usage:{input_tokens:9000,output_tokens:1}}}}));
console.log(JSON.stringify({type:'result',structured_output:output,total_cost_usd:model.includes('haiku')?0.01:0.05,modelUsage:{[model]:{}}}));`,
		{ mode: 0o755 }
	);
	const modelTable = join(root, 'fixture-models.md');
	await writeFile(
		modelTable,
		'## PLAN STEPS\nModel steps use claude-haiku-5-5 then claude-sonnet-5-5 then claude-opus-5-5.\n'
	);
	await mkdir(join(root, 'packages/reports/src/lib/styles'), { recursive: true });
	await writeFile(
		join(root, 'packages/reports/src/lib/styles/app-tokens.css'),
		':root { --fixture-token: #123456; }\n'
	);
	return { PATH: dir + ':' + process.env.PATH, HARNESS_MODEL_STATUS_FILE: modelTable };
}
