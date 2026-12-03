import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';

export const listsBoards = ['ListsDesktop', 'ListsTablet', 'ListsPhone'];
export const listsPaths = listsBoards.map((board) => 'designs/lists/' + board + '.html');
export const listsWidths = [1440, 834, 390];
const sizes: Record<string, string> = {
	ListsDesktop: '1440x960',
	ListsTablet: '834x1112',
	ListsPhone: '390x844'
};

const artboard = (size: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="${size}"><style>:root{--paper:#eeeeee;--ink:#111111;--card:rgb(200,220,250)}:root[data-theme="dark"]{--paper:#111111;--ink:#eeeeee}body{margin:0;padding:24px;background:var(--paper);color:var(--ink);font-family:sans-serif}.card{margin:16px 0;padding:24px;height:120px;background:var(--card)}</style></head><body><h1>Lists</h1><p>Every list you keep, newest first.</p><div class="card"><h2>Groceries</h2><p>12 items</p></div><div class="card"><h2>Errands</h2><p>4 items</p></div><button>Archive</button></body></html>\n`;

/**
 * Commit the Lists canvas with a desktop, a tablet and a phone artboard and save it as the
 * approved design of HubListsPage, the way `harness design page` does after a review.
 */
export async function seedApprovedLists({ root, git }: TemporaryRepo) {
	await mkdir(join(root, 'designs/lists'), { recursive: true });
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	for (const board of listsBoards)
		await writeFile(join(root, 'designs/lists', board + '.html'), artboard(sizes[board]));
	const artboards = listsBoards.map((board) => ({ file: board + '.html', title: board }));
	await writeFile(
		join(root, 'designs/lists/canvas.json'),
		JSON.stringify({ schemaVersion: 1, title: 'Lists', artboards }) + '\n'
	);
	git('add', 'designs');
	git('commit', '-q', '-m', 'chore: approved lists designs');
	const revision = git('rev-parse', 'HEAD');
	const saved = {
		version: 1,
		page: 'HubListsPage',
		decision: 'approved',
		approvalItem: 'fixture-item',
		revision,
		artboards: listsBoards.map((board, i) => ({
			name: board,
			path: listsPaths[i],
			blob: git('rev-parse', 'HEAD:' + listsPaths[i])
		})),
		library: []
	};
	await writeFile(join(root, 'designs/pages/HubListsPage.json'), JSON.stringify(saved) + '\n');
	return revision;
}

/**
 * A fake `claude` that answers a change request with edits of the approved artboard it holds and
 * logs each call. It fails the way a model that does more than it was asked does: on the desktop
 * Sonnet also renames a list, on the tablet Sonnet also repaints the cards, on the phone Haiku
 * edits nothing and Sonnet adds the chip as a magenta block over half the screen. Opus adds only
 * the chip row. Asked to remove the Archive button, every model removes just that; asked to paint
 * the cards, every model gives them the paper colour and touches no element.
 */
export async function changeProviders(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'claude'),
		`#!/usr/bin/env bun
import { appendFileSync } from 'node:fs';
const raw=await Bun.stdin.text();let msg;try{msg=JSON.parse(raw).message.content}catch{msg=[{type:'text',text:raw}]}
const prompt=msg[0].text,images=msg.slice(1),model=process.argv[process.argv.indexOf('--model')+1];
const old=(prompt.split('ARTBOARD-START\\n')[1]??'').split('\\nARTBOARD-END')[0];
const width=(/artboard-size" content="(\\d+)x/.exec(old)??[])[1];
const board=width==='1440'?'desktop':width==='834'?'tablet':'phone';
const change=(/^Change asked: (.*)$/m.exec(prompt)??[])[1]??'';
const cost=model.includes('haiku')?0.01:model.includes('sonnet')?0.05:0.2;
appendFileSync(import.meta.dir+'/calls.log',JSON.stringify({model,board,change,images:images.map(i=>i.source.media_type),old:old.includes('Every list you keep'),only:prompt.includes('Change only what'),feedback:prompt.includes('Correct the measured validation failure')})+'\\n');
console.log(JSON.stringify({type:'system',subtype:'init',model}));
const on=(b,m)=>board===b&&model.includes(m);
const chip='<p style="margin:8px 0"><span style="display:inline-block;padding:4px 10px;background:var(--card)">Due this week</span></p>';
const first='<div class="card"><h2>Groceries</h2>',edits=[];
if(change.includes('Remove'))edits.push({find:'<button>Archive</button>',replace:''});
else if(change.includes('Paint'))edits.push({find:'background:var(--card)}',replace:'background:var(--paper)}'});
else if(on('phone','sonnet'))edits.push({find:'</body>',replace:'<div style="position:absolute;left:0;bottom:0;width:100%;height:50%;background:rgb(255,0,255)">Due this week</div></body>'});
else if(!on('phone','haiku')){edits.push({find:first,replace:chip+first});
if(on('desktop','sonnet'))edits.push({find:'<h2>Errands</h2>',replace:'<h2>Chores</h2>'});
if(on('tablet','sonnet'))edits.push({find:'--card:rgb(200,220,250)',replace:'--card:rgb(250,140,20)'});}
console.log(JSON.stringify({type:'result',structured_output:{edits},total_cost_usd:cost,modelUsage:{[model]:{}}}));
`,
		{ mode: 0o755 }
	);
	return { PATH: dir + ':' + process.env.PATH };
}

/** Stands in for the tracker CLI: answers `show` and keeps the artifact `artifact` was handed. */
export async function fakeTracker(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	const script = `#!/bin/sh
if [ "$1" = show ]; then echo '{}'; else cp "$4" "${dir}/artifact.json"; fi
`;
	await writeFile(join(dir, 'tracker'), script);
	await chmod(join(dir, 'tracker'), 0o755);
	return join(dir, 'artifact.json');
}
