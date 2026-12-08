import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { fixtureCheckArgv, readProof, realPlanFolder } from './partTesterFixture';

/** The size the fixture artboard declares: not the 1440x900 a plan without a size is read at. */
export const proofView = { width: 800, height: 600 };

/**
 * A small approved artboard, as run 153's HubScheduledDialog is: the app with a count badge
 * inside a selected tab, and a dialog page drawn over its right side. The badge is light yellow
 * with a darker yellow border, a pill, 28x22 pixels; the dialog is white, 300x600.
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
.dialog { position: absolute; top: 0; right: 0; box-sizing: border-box; width: 300px; height: 600px;
	padding: 24px; border-left: 1px solid #cfd6e0; background: #fafcfe; color: #1a2330;
	letter-spacing: 0; -webkit-font-smoothing: antialiased; }
.dialog h2 { margin: 0 0 8px; padding: 0; font: 600 18px/24px sans-serif; }
.dialog p { margin: 0; padding: 0; font: 400 14px/20px sans-serif; color: #6f7683; }
</style></head><body><div class="tab"><span class="count">6</span></div>
<section class="dialog"><h2>Scheduled tasks</h2><p>6 upcoming</p></section></body></html>`;

/**
 * The same artboard with the badge right under the top border of the box around it, as
 * HubWorkDialog's Page header lies under its dialog's: a plan cuts such a part with no room.
 */
const borderedArtboard = proofArtboard.replace(
	'padding: 8px 12px;',
	'padding: 0 0 12px; border: 1px solid #cfd6e0;'
);

/** The fixture parts built for that artboard: plan part, file and kind. */
export const proofBadge = ['Proof badge', 'shared-primitives/ProofBadge.svelte', 'component'];
export const proofPage = ['Proof page', 'shared-primitives/ProofPage.svelte', 'page'];
/** A container the design draws the badge in, and a frame cropped at the badge's whole box. */
export const proofTab = ['Proof tab', 'shared-primitives/ProofTab.svelte', 'component'];
export const proofRow = ['Proof row', 'shared-primitives/ProofRow.svelte', 'component'];

/** The stem the badge's crop, report and pictures share. */
export const proofStem = 'proof-badge';

/** The plan's record of the exact render it measured, and that render: its saved artboard. */
export function saveProofRender(root: string, html = proofArtboard) {
	const plan = join(root, realPlanFolder);
	const render = { html: 'artboard-0.html', image: 'artboard-0.png', viewport: proofView };
	writeFileSync(join(plan, render.html), html);
	writeFileSync(join(plan, 'artboard-render.json'), JSON.stringify(render));
}

/**
 * Plan the artboard as the plan does on this computer: render it at its declared size, picture
 * it whole, read the badge's box, cut its crop with four pixels of room and record where it was
 * cut, then fix the rows with the size the design was measured at. The page is the dialog: its
 * rows lie in that element, and its picture is the whole artboard. The same browser draws the
 * design and the built parts, so the same fonts are in both pictures. Another artboard, or a cut
 * with other room, plans the same parts as that one draws them.
 */
export async function planProofBadge(root: string, html = proofArtboard, room = 4) {
	const seen = await inspectPlanBoard(root, html, async (board) => {
		await board.setViewportSize(proofView);
		const elements = await renderedCropBoxes(board);
		const find = (text: string) => elements.find((element) => element.text === text)!;
		const around = ({ x, y, width, height }: { [side: string]: number }) => ({
			x: x - room,
			y: y - room,
			width: width + 2 * room,
			height: height + 2 * room
		});
		const dialog = elements.find((element) => element.tag === 'section')!;
		const tab = elements.find((element) => element.id === find('6').parent)!;
		const texts = [find('Scheduled tasks'), find('6 upcoming')];
		const clips = [find('6').rect, tab.rect].map((rect) => ({ clip: around(rect) }));
		const pictures = [
			await board.screenshot(),
			...(await Promise.all(clips.map((clip) => board.screenshot(clip))))
		];
		return { badge: find('6'), tab, dialog, texts, pictures, elements };
	});
	const plan = join(root, realPlanFolder);
	const [box, tabBox] = [seen.badge.rect, seen.tab.rect];
	const cut = { file: `${proofStem}.png`, x: box.x - room, y: box.y - room };
	const tabCut = { file: 'proof-tab.png', x: tabBox.x - room, y: tabBox.y - room };
	writeFileSync(join(plan, 'artboard-0.png'), seen.pictures[0]);
	writeFileSync(join(plan, cut.file), seen.pictures[1]);
	writeFileSync(join(plan, tabCut.file), seen.pictures[2]);
	const crops = [{ file: 'artboard-0.png', x: 0, y: 0 }, cut, tabCut];
	// The elements each crop was cut around, and the inventory they are found in, as a plan saves.
	const visual = [
		{ image: cut.file, elementIds: [seen.badge.id], separate: false },
		{ image: tabCut.file, elementIds: [seen.tab.id], separate: false }
	];
	writeFileSync(join(plan, 'run.json'), JSON.stringify({ crops, check: { visual } }));
	writeFileSync(join(plan, 'elements.json'), JSON.stringify(seen.elements));
	const text = ({ id, text: value, rect }: (typeof seen.texts)[number]) =>
		({ id, kind: 'text', value, box: rect }) as const;
	const badge = { part: proofBadge[0], box, rows: [text(seen.badge)] };
	const page = { part: proofPage[0], rows: seen.texts.map(text), region: seen.dialog.rect };
	// The containers, as the plan fixes them: no rows of their own, and a slot for the badge.
	const slot = { part: proofBadge[0], prop: 'proofBadge', box };
	const tab = { part: proofTab[0], box: tabBox, rows: [], slots: [slot], picture: tabCut.file };
	const frame = { part: proofBadge[0], prop: 'children', frame: true, box };
	const row = { part: proofRow[0], box, rows: [], slots: [frame], picture: cut.file };
	const parts = [badge, { ...page, picture: 'artboard-0.png' }, tab, row];
	writeFileSync(
		join(plan, 'part-rows.json'),
		JSON.stringify({ parts, page: [], viewport: proofView, read: readProof })
	);
	return box;
}

/** A fixture part's check run in a workspace: its exit, its report and its pictures' names. */
export async function checkedPart(root: string, argv: string[]) {
	const exit = await partTesterCheck(argv, root);
	const flag = (name: string) => argv[argv.indexOf(name) + 1];
	const file = join(flag('--out'), `${flag('--stem')}.json`);
	const report = JSON.parse(readFileSync(file, 'utf8')) as PartReport;
	const shots = report.screenshots.map((shot) => basename(shot));
	return { exit, report, failures: report.failures, shots };
}

/** The colour in the middle of one row of a picture. */
function middle({ width, data }: ReturnType<typeof pngPixels>, row: number) {
	const at = (row * width + Math.floor(width / 2)) * 4;
	return [...data.subarray(at, at + 3)];
}

/**
 * A fixture part judged where a plan cut it on the bordered artboard, with no room, and this
 * computer draws the box around the badge half a pixel off whole pixels, as it does a dialog
 * centred at an odd height; `taller` is the badge's height here when not the plan's. Gives the
 * check, the colours in the middle of the top and bottom rows of the design picture it kept, and
 * of the built part's picture its size, that design cut's size and its top row. The usual plan
 * is put back.
 */
async function judgedHalfDown(root: string, argv: string[], taller?: string) {
	await planProofBadge(root, borderedArtboard, 0);
	const down = borderedArtboard.replace('margin: 40px;', 'margin: 34.5px 40px 40px;');
	saveProofRender(root, taller ? down.replace(' height: 22px;', taller) : down);
	const checked = await checkedPart(root, argv);
	await planProofBadge(root);
	const [out, stem] = ['--out', '--stem'].map((flag) => argv[argv.indexOf(flag) + 1]);
	const kept = checked.shots.find((shot) => shot.includes('.design-'));
	const design = pngPixels(readFileSync(join(out, kept ?? `${stem}.design.png`)));
	const seen = pngPixels(readFileSync(checked.report.picture!.built));
	const cut = [design.width, design.height];
	const built = { size: [seen.width, seen.height], cut, top: middle(seen, 0) };
	return { ...checked, top: middle(design, 0), bottom: middle(design, design.height - 1), built };
}

/**
 * The badge right under that border: the border is painted in the row its box begins in.
 * `offGrid` builds the badge off whole pixels too, half a pixel down and a fraction wider
 * (#1470): its picture is then cut at the pixels it is painted in, as its design cut is.
 */
export const badgeUnderBorder = (root: string, out: string, offGrid = false) =>
	judgedHalfDown(
		root,
		fixtureCheckArgv(out, proofBadge, proofStem, { count: '6', ...(offGrid && { offGrid }) })
	);

/** The fixture badge and its dialog page judged in a workspace; `more` are further arguments. */
export const judgedBadge = (root: string, out: string, more: string[] = []) =>
	checkedPart(root, [...fixtureCheckArgv(out, proofBadge, proofStem, { count: '6' }), ...more]);
export const judgedPage = (root: string, out: string, wrong = '') => {
	const props = { title: 'Scheduled tasks', note: '6 upcoming', wrong };
	return checkedPart(root, fixtureCheckArgv(out, proofPage, 'proof-page', props));
};

/**
 * The tab, that bordered box with the badge as its slot, as this computer draws HubWorkDialog's
 * Dialog frame: half a pixel down, and taller than its crop by what it draws in the slot.
 */
export const tabTallerHere = (root: string, out: string) =>
	judgedHalfDown(root, fixtureCheckArgv(out, proofTab, 'proof-tab-here', {}), ' height: 28px;');
