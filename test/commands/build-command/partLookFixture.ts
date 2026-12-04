import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PublishedPlan } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { holdCrops, realPlanFolder } from './partTesterFixture';

const page = 'HubListDetailPage';
const artboard = 'designs/lists/ListDesktop.html';

/**
 * A small approved artboard with one of each look the contract stage reads: a card around its
 * rows (e1), a heading (e2), a struck item (e5) in a list (e3), a dashed unfilled link (e6), a
 * green switch (e7) and a link in a footer (e9, in e8).
 */
export const lookArtboard = `<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>
body { margin: 0; font: 14px/20px sans-serif; }
.card { width: 400px; padding: 12px; border: 1px solid #b2b8bf; }
.struck { text-decoration: line-through; }
.add { display: inline-block; padding: 4px 8px; border: 1px dashed #b2b8bf; }
.switch { display: inline-block; width: 44px; height: 24px; border-radius: 12px; background: #34d399; }
</style></head><body><section class="card"><h3>Done</h3><ul><li><b class="struck">Bread</b></li></ul>
<a class="add" href="#add">Add an agent</a><i class="switch" role="switch" aria-label="Show on Home"></i>
<div><a href="#more">Show 3 more</a></div></section></body></html>`;

/**
 * The phone artboard of the same page, a layout of its own: a back link and the heading on one
 * line, the struck item, and the field with its button at the bottom. No agent chip, no switch
 * and no footer link. The page is a full screen drawn over the app's tab bar, as the real one is.
 */
export const phoneArtboard = `<!doctype html><html><head><meta name="artboard-size" content="390x844" />
<style>
body { margin: 0; font: 14px/20px sans-serif; }
.tabs { position: absolute; inset: auto 0 0 0; height: 48px; }
.screen { position: absolute; inset: 0; display: flex; flex-direction: column; background: #fff; }
.bar { display: flex; gap: 8px; padding: 12px; }
.struck { text-decoration: line-through; }
ul { flex: 1; }
</style></head><body><nav class="tabs"><a href="#home">Home</a></nav>
<main class="screen"><header class="bar"><a href="#back" aria-label="Back">&lsaquo;</a><h1>Done</h1></header>
<ul><li><b class="struck">Bread</b></li></ul>
<form class="bar"><input aria-label="New item" placeholder="Add an item" /><button>Add</button></form></main></body></html>`;
const phone = 'designs/lists/ListPhone.html';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const part = (name: string, usedBy: string[]) => ({
	...{ name, description: name, usedBy },
	image: `${slug(name)}.png`
});

/** Tokens for the plain colours the small artboards draw in: their text, link, line and switch. */
const lookTheme =
	'--hx-fixture-ink: #000000; --hx-fixture-link: #0000ee; --hx-fixture-line: #b2b8bf; --hx-fixture-fill: #34d399;';

/**
 * Give the workspace's Hub a light theme of its own: the real style sheets, copied, with these
 * token values declared last. A fixture decides which design colours the theme has a token for.
 */
export function fixtureTheme(root: string, tokens: string) {
	const styles = join(root, 'packages/hub/src/lib/styles');
	if (lstatSync(styles).isSymbolicLink()) {
		const real = realpathSync(styles);
		unlinkSync(styles);
		cpSync(real, styles, { recursive: true });
	}
	appendFileSync(join(styles, 'hub-list.css'), `\n:root[data-theme='light'] { ${tokens} }\n`);
}

/** The crop roots of that artboard's plan: a card, and a part cropped at its two ends. */
const visual = [
	{ name: page, elementIds: [] },
	{ name: 'Done card', elementIds: ['e1'] },
	{ name: 'Done ends', elementIds: ['e2', 'e8'] }
];

/** One approved design to plan: its two artboards, its crop roots and its parts under the page. */
const listSheet = {
	...{ desktop: lookArtboard, phone: phoneArtboard, visual },
	...{ main: ['Done card'], shared: [['Done ends', 'Done card']] as string[][] }
};

/**
 * Approve the small artboard in a fixture workspace and plan it there: the design is committed
 * and recorded in designs/pages, and the plan's element tree is read from it by the plan's own
 * script on this computer, so the same file renders to the same rectangles whatever its fonts.
 * The workspace's theme gets a token for each plain colour of the artboard, or the tokens given.
 */
export async function planLookArtboard(
	root: string,
	design: { phone: boolean; theme?: string } = { phone: true },
	sheet = listSheet
): Promise<PublishedPlan> {
	fixtureTheme(root, design.theme ?? lookTheme);
	const git = (...args: string[]) => String(execFileSync('git', args, { cwd: root })).trim();
	mkdirSync(join(root, dirname(artboard)), { recursive: true });
	writeFileSync(join(root, artboard), sheet.desktop);
	writeFileSync(join(root, phone), sheet.phone);
	git('add', artboard, phone);
	git('commit', '-q', '-m', 'feat: the approved list design');
	const blob = (path: string) => git('rev-parse', `HEAD:${path}`);
	const board = { name: 'A list', path: artboard, blob: blob(artboard) };
	const small = { name: 'A list on iPhone', path: phone, blob: blob(phone) };
	const approved = {
		...{ version: 1, page, decision: 'approved', approvalItem: 'sbk6zejn71' },
		...{
			revision: git('rev-parse', 'HEAD'),
			artboards: design.phone ? [board, small] : [board],
			library: []
		}
	};
	mkdirSync(join(root, 'designs/pages'), { recursive: true });
	writeFileSync(join(root, `designs/pages/${page}.json`), JSON.stringify(approved));
	const elements = await inspectPlanBoard(root, sheet.desktop, async (board) => {
		await board.setViewportSize({ width: 800, height: 600 });
		return renderedCropBoxes(board);
	});
	writeFileSync(join(root, realPlanFolder, 'elements.json'), JSON.stringify(elements));
	writeFileSync(join(root, realPlanFolder, 'check.json'), JSON.stringify({ visual: sheet.visual }));
	const main = [part(page, []), ...sheet.main.map((name) => part(name, [page]))];
	const shared = sheet.shared.map(([name, usedBy]) => part(name, [usedBy]));
	holdCrops(root, [...main, ...shared]);
	return {
		...{ name: page, folder: realPlanFolder, designRevision: approved.revision },
		...{
			approvalItem: approved.approvalItem,
			artboards: design.phone ? [artboard, phone] : [artboard],
			data: []
		},
		...{ main, shared }
	};
}

/**
 * Save the render a plan measured, as the plan does: the exact markup and viewport in its run
 * folder, and the element tree read from them on this computer.
 */
export async function savePlanRender(
	root: string,
	html: string,
	viewport: { width: number; height: number }
) {
	const folder = join(root, realPlanFolder);
	const elements = await inspectPlanBoard(root, html, async (board) => {
		await board.setViewportSize(viewport);
		return renderedCropBoxes(board);
	});
	const blob = String(execFileSync('git', ['rev-parse', `HEAD:${artboard}`], { cwd: root })).trim();
	const render = { html: 'artboard-0.html', blob, viewport };
	writeFileSync(join(folder, 'artboard-0.html'), html);
	writeFileSync(join(folder, 'artboard-render.json'), JSON.stringify(render));
	writeFileSync(join(folder, 'elements.json'), JSON.stringify(elements));
}
