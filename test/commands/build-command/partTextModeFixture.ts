import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { proofBadge, proofStem, proofView, saveProofRender } from './partPictureFixture';
import { readProof, realPlanFolder } from './partTesterFixture';

/** The text the badge shows: enough of it that a text mode decides the picture proof. */
export const word = 'Open plan';

const page = (css: string, body: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>
html, body { margin: 0; }
body { background: #f2f5fa; }
.count { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
	min-width: 28px; height: 22px; padding: 0 8px; border: 1px solid #e2c262; border-radius: 11px;
	background: #f6e7b4; color: #6b4a00; font: 600 12px/1 sans-serif; letter-spacing: 0; }
${css}
</style></head><body>${body}</body></html>`;

/**
 * The badge inside a rounded dialog on a layer of its own, as a dialog centred with a 3D
 * transform is and as the dialogs of HubPlansDialog and HubWorkDialog are above their fixed
 * scrim. The layer is not opaque at its corners, so Chromium on Linux draws its text in gray;
 * the text of a plain page it draws with LCD edges.
 */
export const dialogArtboard = page(
	`.dialog { position: absolute; top: 80px; left: 50%; box-sizing: border-box; width: 400px;
	padding: 24px; border-radius: 12px; background: #e0e6ef; transform: translate3d(-50%, 0, 0); }`,
	`<section class="dialog"><span class="count">${word}</span></section>`
);

/** The same badge on the plain page, where Chromium on Linux draws LCD text unless told not to. */
export const plainArtboard = page(
	'.tab { display: inline-flex; margin: 40px; padding: 8px 12px; background: #e0e6ef; }',
	`<div class="tab"><span class="count">${word}</span></div>`
);

type Inspect = <T>(root: string, html: string, run: (page: Page) => Promise<T>) => Promise<T>;

/**
 * An artboard pictured as plans were before the build asked for a text mode: by a browser
 * launched with no switches, which draws LCD text wherever the computer and the layer allow.
 */
export const earlierBoard: Inspect = async (_root, html, run) => {
	const browser = await chromium.launch();
	try {
		const board = await browser.newPage({ javaScriptEnabled: false });
		await board.setContent(html, { waitUntil: 'load' });
		return await run(board);
	} finally {
		await browser.close();
	}
};

/**
 * Plan the badge of one artboard as the plan does on this computer: render the artboard, read
 * the badge's box, cut its crop with four pixels of room, record where, and fix its rows.
 */
export async function planWordBadge(
	root: string,
	html: string,
	inspect: Inspect = inspectPlanBoard
) {
	const room = 4;
	const seen = await inspect(root, html, async (board) => {
		await board.setViewportSize(proofView);
		const badge = (await renderedCropBoxes(board)).find((element) => element.text === word)!;
		const { x, y, width, height } = badge.rect;
		const clip = { x: x - room, y: y - room, width: width + 2 * room, height: height + 2 * room };
		return { badge, crop: await board.screenshot({ clip }) };
	});
	const plan = join(root, realPlanFolder);
	const { id, rect: box } = seen.badge;
	saveProofRender(root, html);
	writeFileSync(join(plan, `${proofStem}.png`), seen.crop);
	const crops = [{ file: `${proofStem}.png`, x: box.x - room, y: box.y - room }];
	writeFileSync(join(plan, 'run.json'), JSON.stringify({ crops }));
	const parts = [{ part: proofBadge[0], box, rows: [{ id, kind: 'text', value: word, box }] }];
	const rows = { parts, page: [], viewport: proofView, read: readProof };
	writeFileSync(join(plan, 'part-rows.json'), JSON.stringify(rows));
	return seen.crop;
}
