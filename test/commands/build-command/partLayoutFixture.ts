import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { readProof, realPlanFolder } from './partTesterFixture';

const view = { width: 800, height: 600 };
const links = ['Home', 'Tasks', 'Agents'];

/**
 * A small approved artboard of an app shell: a sidebar that spans the artboard's height, the
 * shared layout part, beside the page's own heading and line.
 */
export const shellArtboard = `<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>
html, body { margin: 0; }
body { display: flex; height: 600px; background: #f2f5fa; }
.side { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; width: 200px;
	padding: 16px; border-right: 1px solid #cfd6e0; background: #fafcfe; }
.side a { font: 600 14px/20px sans-serif; letter-spacing: 0; color: #1a2330; text-decoration: none;
	-webkit-font-smoothing: antialiased; }
.main { flex: 1; padding: 24px; }
.main h1 { margin: 0 0 8px; font: 600 20px/28px sans-serif; color: #1a2330; }
.main p { margin: 0; font: 400 14px/20px sans-serif; color: #6f7683; }
</style></head><body><nav class="side">${links.map((name) => `<a href="#${name.toLowerCase()}">${name}</a>`).join('')}</nav>
<main class="main"><h1>Open tasks</h1><p>Three are due</p></main></body></html>`;

/** The fixture parts built for that artboard: plan part, file and kind. */
export const proofSidebar = ['Proof sidebar', 'shared-primitives/ProofSidebar.svelte', 'layout'];
export const proofShell = ['Proof shell', 'planning-collaboration/ProofShell.svelte', 'page'];

/** The example props of the sidebar, and of the page that uses it. */
export const sidebarProps = {
	links: links.map((label) => ({ label, href: `#${label.toLowerCase()}` }))
};
export const shellProps = { ...sidebarProps, title: 'Open tasks', note: 'Three are due' };

/**
 * Plan the shell as the plan does on this computer: the sidebar is cropped with four pixels of
 * room where the artboard has room, and its rows are its three links; the page's rows are those
 * links and its own two texts. Only the sidebar is fixed a picture: these cases judge how a
 * layout part is rendered and used, and the page's own picture is judged elsewhere.
 */
export async function planProofShell(root: string) {
	const seen = await inspectPlanBoard(root, shellArtboard, async (board) => {
		await board.setViewportSize(view);
		const elements = await renderedCropBoxes(board);
		const side = elements.find((element) => element.tag === 'nav')!.rect;
		const clip = { x: 0, y: 0, width: side.width + 4, height: side.height };
		return { elements, side, crop: await board.screenshot({ clip }) };
	});
	const plan = join(root, realPlanFolder);
	const find = (text: string) => seen.elements.find((element) => element.text === text)!;
	const text = (value: string) =>
		({ id: find(value).id, kind: 'text', value, box: find(value).rect }) as const;
	// A link is read as a design reads it: its text, and the control with that name.
	const link = (name: string) => [text(name), { ...text(name), kind: 'control', role: 'link' }];
	const side = { part: proofSidebar[0], box: seen.side, rows: links.flatMap(link) };
	const page = [...links.flatMap(link), text('Open tasks'), text('Three are due')];
	const parts = [
		{ ...side, picture: 'proof-sidebar.png' },
		{ part: proofShell[0], rows: page }
	];
	const fixed = { parts, page: [], viewport: view, read: readProof };
	writeFileSync(join(plan, 'proof-sidebar.png'), seen.crop);
	writeFileSync(
		join(plan, 'run.json'),
		JSON.stringify({ crops: [{ file: 'proof-sidebar.png', x: 0, y: 0 }] })
	);
	writeFileSync(join(plan, 'part-rows.json'), JSON.stringify(fixed));
	return seen.side;
}
