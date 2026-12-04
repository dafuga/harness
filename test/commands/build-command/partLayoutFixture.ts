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

const rule = 'box-sizing: border-box; background: #fafcfe;';
const words = 'letter-spacing: 0; color: #1a2330; -webkit-font-smoothing: antialiased;';
const board = (size: string, style: string, body: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="${size}" /><style>html, body { margin: 0; } body { background: #f2f5fa; } p { margin: 24px; font: 400 14px/20px sans-serif; color: #6f7683; } ${style}</style></head><body>${body}</body></html>`;

/** A dialog over the page: a frame with a header of its own above the body a page fills. */
export const frameArtboard = board(
	'800x600',
	`.frame { position: absolute; left: 400px; top: 0; width: 400px; height: 600px; border-left: 1px solid #cfd6e0; ${rule} }
.frame header { height: 60px; padding: 16px 24px; border-bottom: 1px solid #cfd6e0; box-sizing: border-box; }
.frame h2 { margin: 0; font: 600 20px/28px sans-serif; ${words} }`,
	'<section class="frame"><header><h2>Scheduled</h2></header><div class="body"><p>Three are due</p><p>Two are paused</p></div></section>'
);

/** A phone page: its content above the tab bar every phone page shares. */
export const tabArtboard = board(
	'390x600',
	`.bar { position: absolute; left: 0; top: 544px; display: flex; gap: 24px; width: 390px; height: 56px; padding: 18px 24px; border-top: 1px solid #cfd6e0; ${rule} }
.bar a { font: 600 14px/20px sans-serif; text-decoration: none; ${words} }`,
	'<main><p>Three are due</p></main><nav class="bar"><a href="#home">Home</a><a href="#tasks">Tasks</a></nav>'
);

/** The layout parts with a content slot built for those artboards: plan part, file and kind. */
const shellPart = (name: string, file: string) => [name, `shared-primitives/${file}`, 'layout'];
export const proofSideShell = shellPart('Proof side shell', 'ProofSideShell.svelte');
export const proofFrame = shellPart('Proof frame', 'ProofFrame.svelte');
export const proofHeader = shellPart('Proof header', 'ProofHeader.svelte');
export const proofTabBar = shellPart('Proof tab bar', 'ProofTabBar.svelte');
/** The same bar as today's plans have it: on the phone artboard, with no slot. */
export const proofPlainTabBar = shellPart('Proof plain tab bar', 'ProofTabBar.svelte');
export const frameProps = { title: 'Scheduled' };
export const tabProps = { tabs: ['Home', 'Tasks'].map((label) => ({ label, href: `#${label}` })) };
const phone = { width: 390, height: 600 };

/** One artboard as the plan reads it: its elements, and the crop of one of them with its room. */
async function cut(root: string, [html, tag]: string[], size: typeof view, room: number[]) {
	return inspectPlanBoard(root, html, async (page) => {
		await page.setViewportSize(size);
		const elements = await renderedCropBoxes(page);
		const box = elements.find((element) => element.tag === tag)!.rect;
		const [left, top, right = 0, bottom = 0] = room;
		const at = { x: box.x - left, y: box.y - top };
		const clip = { ...at, width: box.width + left + right, height: box.height + top + bottom };
		return { elements, box, at, crop: await page.screenshot({ clip }) };
	});
}
const textOf = (seen: Awaited<ReturnType<typeof cut>>, value: string) => {
	const found = seen.elements.find((element) => element.text === value)!;
	return { id: found.id, kind: 'text', value, box: found.rect } as const;
};
const linkOf = (seen: Awaited<ReturnType<typeof cut>>, name: string) => [
	textOf(seen, name),
	{ ...textOf(seen, name), kind: 'control', role: 'link' }
];

/**
 * The layout parts with a slot, planned as the build fixes them: the frame's slot is its inner
 * box below its header, the tab bar's the phone artboard above it, and the side shell's what
 * the artboard shows beside the sidebar. Each is held against the crop of its own region.
 */
async function slotParts(root: string, side: Awaited<ReturnType<typeof cut>>['box']) {
	const frame = await cut(root, [frameArtboard, 'section'], view, [4, 0]);
	const header = await cut(root, [frameArtboard, 'header'], view, [0, 0, 0, 4]);
	const bar = await cut(root, [tabArtboard, 'nav'], phone, [0, 4]);
	const derived = { from: 'derived' };
	const slot = (name: string, [x, y, width, height]: number[]) => ({
		shell: { name, box: { x, y, width, height }, ...derived }
	});
	// Each part of another artboard names the render its crop was cut from, as the build fixes it.
	const tabBar = {
		...{ box: bar.box, view: phone, picture: 'proof-tabbar.png' },
		rows: ['Home', 'Tasks'].flatMap((name) => linkOf(bar, name)),
		board: { html: 'artboard-1.html', viewport: phone }
	};
	const parts = [
		{ part: proofSideShell[0], box: side, ...slot('page-content', [200, 0, 600, 600]) },
		{
			...{ part: proofFrame[0], box: frame.box, rows: [textOf(frame, 'Scheduled')] },
			...{ picture: 'proof-frame.png', ...slot('dialog-body', [401, 60, 399, 540]) },
			board: { html: 'artboard-2.html', viewport: view }
		},
		{
			...{ part: proofHeader[0], box: header.box, rows: [textOf(header, 'Scheduled')] },
			picture: 'proof-header.png',
			board: { html: 'artboard-2.html', viewport: view }
		},
		{ ...tabBar, part: proofTabBar[0], ...slot('page-content', [0, 0, 390, 544]) },
		{ ...tabBar, part: proofPlainTabBar[0] }
	];
	const crops = [
		{ file: 'proof-frame.png', ...frame.at, bytes: frame.crop },
		{ file: 'proof-header.png', ...header.at, bytes: header.crop },
		{ file: 'proof-tabbar.png', ...bar.at, bytes: bar.crop }
	];
	return { parts, crops };
}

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
	const slotted = await slotParts(root, seen.side);
	const [shell, ...rest] = slotted.parts;
	const parts = [
		{ ...side, picture: 'proof-sidebar.png' },
		{ part: proofShell[0], rows: page },
		{ ...side, ...shell, picture: 'proof-sidebar.png' },
		...rest
	];
	const fixed = { parts, page: [], viewport: view, read: readProof };
	writeFileSync(join(plan, 'proof-sidebar.png'), seen.crop);
	for (const crop of slotted.crops) writeFileSync(join(plan, crop.file), crop.bytes);
	// The plan's saved render is the desktop artboard; the phone's and the dialog's lie beside it.
	const boards = [shellArtboard, tabArtboard, frameArtboard];
	boards.forEach((html, index) => writeFileSync(join(plan, `artboard-${index}.html`), html));
	const render = { html: 'artboard-0.html', viewport: view };
	writeFileSync(join(plan, 'artboard-render.json'), JSON.stringify(render));
	const crops = slotted.crops.map(({ file, x, y }) => ({ file, x, y }));
	writeFileSync(
		join(plan, 'run.json'),
		JSON.stringify({ crops: [{ file: 'proof-sidebar.png', x: 0, y: 0 }, ...crops] })
	);
	writeFileSync(join(plan, 'part-rows.json'), JSON.stringify(fixed));
	return seen.side;
}
