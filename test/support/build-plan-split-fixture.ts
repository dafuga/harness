import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runHarness } from './cli';
import { artboard, seedApproval } from './build-plan-fixture';

const row = (name: string, count: number) =>
	'<li style="display:flex;gap:24px;height:24px;margin:8px"><span>' +
	name +
	'</span><b>' +
	count +
	'</b></li>';
const list =
	'<h1 style="margin:0 0 16px">Chores</h1>' +
	'<ul style="list-style:none;margin:0 0 24px;padding:8px;width:300px;border:2px solid black">' +
	[row('Water plants', 2), row('Sweep floors', 5), row('Clean sinks', 7)].join('') +
	'</ul>';
const page = (height: number, entry: string) =>
	'<meta name="artboard-size" content="600x' +
	height +
	'"><body style="margin:0;font:14px Arial"><main style="padding:20px">' +
	list +
	entry +
	'</main></body>';
/** A framed list of rows, and a strip holding a field and a button: two parts too big for one build. */
const strip = page(
	400,
	'<form style="display:flex;gap:24px;padding:12px;width:340px">' +
		'<input placeholder="New chore" style="width:180px"><button type="button">Add</button></form>'
);
/** The same list over a notes field that alone covers most of the artboard. */
export const largeField = page(
	700,
	'<form style="display:flex;flex-direction:column;align-items:start;gap:24px">' +
		'<textarea placeholder="Notes" style="width:540px;height:420px"></textarea>' +
		'<button type="button">Add</button></form>'
);
/** The replies a plan run records, for a model that listed no shared part at all. */
function replies(ids: Record<'list' | 'entry', string>) {
	const parts = ['ExamplePage', 'Chore list', 'Chore entry'];
	const need = { name: 'Chore store', description: 'Keeps the chores.', usedBy: ['Chore list'] };
	return {
		data: { data: [need] },
		main: { sections: parts.slice(1).map((name) => ({ name, description: name + ' region.' })) },
		shared: { components: [] },
		'elements-0': {
			items: [
				{ name: 'Chore list', ids: [ids.list] },
				{ name: 'Chore entry', ids: [ids.entry] }
			]
		},
		'vision-check-0-0': {
			items: parts.map((name) => ({ name, problem: 'none', reason: 'Visible design content' }))
		}
	};
}
async function record(folder: string, ids: Record<'list' | 'entry', string>) {
	await mkdir(folder, { recursive: true });
	for (const [stage, output] of Object.entries(replies(ids))) {
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
			output
		};
		await writeFile(join(folder, 'step-' + stage + '-1.json'), JSON.stringify(step));
	}
}
export async function approvedScreen(
	root: string,
	git: (...args: string[]) => string,
	screen: string
) {
	const dir = join(root, 'designs/example');
	await mkdir(dir, { recursive: true });
	await writeFile(join(root, artboard), screen);
	const canvas = { schemaVersion: 1, title: 'Example canvas' };
	const artboards = [{ file: 'Example.html', title: 'Example screen' }];
	await writeFile(join(dir, 'canvas.json'), JSON.stringify({ ...canvas, artboards }));
	git('add', '.');
	git('commit', '-qm', 'design canvas');
	const revision = git('rev-parse', 'HEAD');
	const env = await seedApproval(root, revision, git('rev-parse', 'HEAD:' + artboard));
	git('add', 'specification');
	git('commit', '-qm', 'approved design request');
	await runHarness(['design', 'page', 'ExamplePage'], root, true, env);
	await rm(join(root, 'specification'), { recursive: true });
	git('add', '-A', 'designs', 'specification');
	git('commit', '-qm', 'saved manifest');
	return env;
}
/** Plans the screen in MOCK mode: recorded replies only, no model call. */
export async function mockSplitPlan(
	root: string,
	git: (...args: string[]) => string,
	screen = strip
) {
	const env = await approvedScreen(root, git, screen);
	const folder = join(root, 'fixture-replies');
	await record(folder, { list: 'e3', entry: 'e13' });
	const args = ['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'];
	return runHarness(args, root, false, env);
}
