import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { readProof, realPlanFolder } from './partTesterFixture';

/** The size the fixture artboard declares: not the 1440x900 a plan without a size is read at. */
export const proofView = { width: 800, height: 600 };

/**
 * A small approved artboard: a count badge inside a selected tab, as run 153's Filter count
 * badge is. The badge is light yellow with a darker yellow border, a pill, 28x22 pixels.
 */
export const proofArtboard = `<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>
html, body { margin: 0; }
body { background: #f2f5fa; }
.tab { display: inline-flex; margin: 40px; padding: 8px 12px; background: #e0e6ef; }
.count { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
	min-width: 28px; height: 22px; padding: 0 8px; border: 1px solid #e2c262; border-radius: 11px;
	background: #f6e7b4; color: #6b4a00; font: 600 12px/1 sans-serif; letter-spacing: 0;
	-webkit-font-smoothing: antialiased; }
</style></head><body><div class="tab"><span class="count">6</span></div></body></html>`;

/** The fixture part built for that badge: plan part, file and kind. */
export const proofBadge = ['Proof badge', 'shared-primitives/ProofBadge.svelte', 'component'];

/** The stem the badge's crop, report and pictures share. */
export const proofStem = 'proof-badge';

/**
 * Plan the badge as the plan does on this computer: render the artboard at its declared size,
 * read the badge's box, cut its crop with four pixels of room and record where it was cut, then
 * fix the rows with the size the design was measured at. The same browser draws the design and
 * the built part, so the same fonts are in both pictures.
 */
export async function planProofBadge(root: string) {
	const room = 4;
	const { box, id, crop } = await inspectPlanBoard(root, proofArtboard, async (board) => {
		await board.setViewportSize(proofView);
		const badge = (await renderedCropBoxes(board)).find((element) => element.text === '6')!;
		const { x, y, width, height } = badge.rect;
		const clip = { x: x - room, y: y - room, width: width + 2 * room, height: height + 2 * room };
		return { box: badge.rect, id: badge.id, crop: await board.screenshot({ clip }) };
	});
	const plan = join(root, realPlanFolder);
	const cut = { file: `${proofStem}.png`, x: box.x - room, y: box.y - room };
	writeFileSync(join(plan, cut.file), crop);
	writeFileSync(join(plan, 'run.json'), JSON.stringify({ crops: [cut] }));
	const row = { id, kind: 'text', value: '6', box };
	const fixed = {
		parts: [{ part: proofBadge[0], box, rows: [row] }],
		page: [],
		viewport: proofView,
		read: readProof
	};
	writeFileSync(join(plan, 'part-rows.json'), JSON.stringify(fixed));
	return box;
}
