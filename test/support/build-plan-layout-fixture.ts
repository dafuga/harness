import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const homeHtml = `<!doctype html><html><head><meta name="artboard-size" content="1440x900"><style>
*{box-sizing:border-box;margin:0;padding:0;font-family:sans-serif}
body{width:1440px;height:900px;position:relative;background:#f8f7f3}
aside.sidebar{position:absolute;left:0;top:0;width:220px;height:900px;background:#f3f1eb;border-right:1px solid #ddd;padding:16px}
header.topbar{position:absolute;left:220px;top:0;width:1220px;height:60px;background:#fff;border-bottom:1px solid #ddd;display:flex;align-items:center;padding:0 24px}
main.content{position:absolute;left:220px;top:60px;width:1220px;height:840px;padding:24px}
section.summary{background:#fff;border:1px solid #ddd;border-radius:8px;padding:16px;width:420px}
span.badge{display:inline-block;padding:4px 10px;border-radius:12px;background:#fde;color:#912;font-size:13px}
</style></head><body>
<aside class="sidebar"><div>Harness Hub</div><nav><a href="#home">Home</a><a href="#tasks">Tasks</a><a href="#lists">Lists</a></nav></aside>
<header class="topbar"><h1>Home</h1><span class="badge">3 need you</span></header>
<main class="content"><section class="summary"><h2>Needs you</h2><p>Review open items</p></section></main>
</body></html>`;

export const homePhoneHtml = `<!doctype html><html><head><meta name="artboard-size" content="390x844"><style>
*{box-sizing:border-box;margin:0;padding:0;font-family:sans-serif}
body{width:390px;height:844px;position:relative;background:#f8f7f3}
header.topbar{height:56px;background:#fff;border-bottom:1px solid #ddd;padding:16px}
main.content{padding:16px}
nav.tabbar{position:absolute;left:0;top:763px;width:390px;height:81px;background:#fff;border-top:1px solid #ddd;display:flex;justify-content:space-around;align-items:center}
</style></head><body>
<header class="topbar"><h1>Home</h1></header>
<main class="content"><p>Summary</p></main>
<nav class="tabbar"><a href="#home">Home</a><a href="#tasks">Tasks</a><a href="#lists">Lists</a><a href="#more">More</a></nav>
</body></html>`;

export const dialogHtml = `<!doctype html><html><head><meta name="artboard-size" content="1440x900"><style>
*{box-sizing:border-box;margin:0;padding:0;font-family:sans-serif}
body{width:1440px;height:900px;position:relative;background:#f8f7f3}
aside.sidebar{position:absolute;left:0;top:0;width:220px;height:900px;background:#f3f1eb;border-right:1px solid #ddd;padding:16px}
header.topbar{position:absolute;left:220px;top:0;width:1220px;height:60px;background:#fff;border-bottom:1px solid #ddd;display:flex;align-items:center;padding:0 24px}
div.scrim{position:absolute;inset:0;background:rgba(0,0,0,0.2)}
section[role="dialog"]{position:absolute;left:920px;top:0;width:520px;height:900px;background:#fff;border-left:1px solid #ccc}
header.head{height:68px;padding:16px 20px;border-bottom:1px solid #e5e5e5;display:flex;justify-content:space-between;align-items:center}
div.body{padding:20px}
ul.items{list-style:none;display:flex;flex-direction:column;gap:8px}
li.row{padding:12px;border:1px solid #ddd;border-radius:8px;background:#fafafa}
</style></head><body>
<aside class="sidebar"><div>Harness Hub</div><nav><a href="#home">Home</a><a href="#tasks">Tasks</a><a href="#lists">Lists</a></nav></aside>
<header class="topbar"><h1>Home</h1></header>
<div class="scrim"></div>
<section role="dialog" aria-modal="true">
  <header class="head"><h2>Scheduled tasks</h2><button aria-label="Close">x</button></header>
  <div class="body"><ul class="items"><li class="row">Daily sync</li><li class="row">Weekly check</li></ul></div>
</section>
</body></html>`;

const fakeProvider = `#!/usr/bin/env bun
const raw = await Bun.stdin.text();
const msg = raw.trimStart().startsWith('{') ? JSON.parse(raw).message.content : [{ text: raw }];
const prompt = msg[0].text;
const model = process.argv[process.argv.indexOf('--model') + 1];
const isDialog = prompt.includes('HubDialogPage') || prompt.includes('Scheduled tasks');
let output;
if (prompt.startsWith('Step 1.')) {
  output = { data: [{ name: isDialog ? 'Scheduled items' : 'Home summary', description: 'Visible records.', usedBy: [isDialog ? 'Task list' : 'Summary card'] }] };
} else if (prompt.startsWith('Step 2.')) {
  output = { sections: [isDialog ? { name: 'Task list', description: 'List of scheduled tasks.' } : { name: 'Summary card', description: 'Needs you summary card.' }] };
} else if (prompt.startsWith('Step 3.')) {
  output = { components: [isDialog
    ? { name: 'Task row', description: 'One scheduled task row.', usedBy: ['Task list'], decision: 'new', library: '' }
    : { name: 'Status badge', description: 'Small status badge.', usedBy: ['HubHomePage'], decision: 'new', library: '' }
  ] };
} else if (prompt.startsWith('Select rendered elements')) {
  const lines = prompt.split('\\n');
  const rows = JSON.parse(lines.find((s) => s.startsWith('Parts: ')).slice(7));
  const findId = (needle) => lines.find((s) => s.includes(needle))?.split('|')[0];
  output = { items: rows.map((r) => {
    if (r.name === 'Summary card') return { name: r.name, ids: [findId('|section|')] };
    if (r.name === 'Status badge') return { name: r.name, ids: [findId('|3 need you|')] };
    if (r.name === 'Task list') return { name: r.name, ids: [findId('|ul|')] };
    if (r.name === 'Task row') return { name: r.name, ids: [findId('|Daily sync|')] };
    return { name: r.name, ids: [lines[1].split('|')[0]] };
  }) };
} else if (prompt.startsWith('Inspect each crop')) {
  const rows = JSON.parse(prompt.split('\\n').find((s) => s.startsWith('Rows: ')).slice(6));
  output = { items: rows.map((r) => ({ name: r.name, problem: 'none', reason: 'Clean crop.' })) };
} else { process.exit(4); }
console.log(JSON.stringify({ type: 'system', subtype: 'init', model }));
console.log(JSON.stringify({ type: 'result', structured_output: output, total_cost_usd: 0, modelUsage: { [model]: {} } }));
`;

export async function seedLayoutPages(root: string, git: (...args: string[]) => string) {
	const dir = join(root, 'designs/layout-demo');
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, 'HomeDesktop.html'), homeHtml);
	await writeFile(join(dir, 'HomePhone.html'), homePhoneHtml);
	await writeFile(join(dir, 'DialogDesktop.html'), dialogHtml);
	await writeFile(
		join(dir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			title: 'Layout demo',
			artboards: [
				{ file: 'HomeDesktop.html', title: 'Home desktop' },
				{ file: 'HomePhone.html', title: 'Home phone' },
				{ file: 'DialogDesktop.html', title: 'Dialog desktop' }
			]
		})
	);
	git('add', 'designs');
	git('commit', '-qm', 'layout demo canvas');
	const rev = git('rev-parse', 'HEAD');
	await writeManifest(root, rev, {
		page: 'HubHomePage',
		artboards: [
			{
				name: 'HubHomePage',
				path: 'designs/layout-demo/HomeDesktop.html',
				blob: git('rev-parse', 'HEAD:designs/layout-demo/HomeDesktop.html')
			},
			{
				name: 'HubHomePage phone',
				path: 'designs/layout-demo/HomePhone.html',
				blob: git('rev-parse', 'HEAD:designs/layout-demo/HomePhone.html')
			}
		]
	});
	await writeManifest(root, rev, {
		page: 'HubDialogPage',
		artboards: [
			{
				name: 'HubDialogPage',
				path: 'designs/layout-demo/DialogDesktop.html',
				blob: git('rev-parse', 'HEAD:designs/layout-demo/DialogDesktop.html')
			}
		]
	});
	git('add', 'designs/pages');
	git('commit', '-qm', 'approved page manifests');
	return await layoutEnv(root, rev);
}

async function writeManifest(
	root: string,
	revision: string,
	art: { page: string; artboards: { name: string; path: string; blob: string }[] }
) {
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	await writeFile(
		join(root, 'designs/pages', art.page + '.json'),
		JSON.stringify(
			{
				version: 1,
				page: art.page,
				decision: 'approved',
				approvalItem: 'fixture',
				revision,
				artboards: art.artboards,
				library: []
			},
			null,
			2
		)
	);
}

async function layoutEnv(root: string, revision: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, 'claude'), fakeProvider, { mode: 0o755 });
	const hash = createHash('sha256').update(revision).digest('hex').slice(0, 12);
	await writeFile(
		join(dir, 'tracker'),
		'#!/usr/bin/env bun\nconsole.log(' + JSON.stringify(JSON.stringify({ id: hash })) + ');\n',
		{ mode: 0o755 }
	);
	const modelTable = join(root, 'fixture-models.md');
	await writeFile(
		modelTable,
		'## PLAN STEPS\nModel steps use claude-haiku-5-5 then claude-sonnet-5-5 then claude-opus-5-5.\n'
	);
	return { PATH: dir + ':' + process.env.PATH, HARNESS_MODEL_STATUS_FILE: modelTable };
}
