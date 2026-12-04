import type {
	CropRect,
	Elements
} from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';

/** The artboard the listed elements were measured on. */
export const listBoard = { width: 1440, height: 960 };

type Item = Elements[number];
const size = ({ width, height }: CropRect) =>
	[width, height].map((v) => Math.max(8, Math.round(v / 8) * 8)).join('x');
/** One listed element, named as "id parent tag". */
function item(named: string, rect: CropRect, more: Partial<Item> = {}): Item {
	const [id, parent, tag] = named.split(' ');
	const plain = { role: '', label: '', text: '', painted: false, trimmed: false };
	return { id, parent, tag, ...plain, size: size(rect), rect, ...more };
}

/** One row of the list as a plan lists it: the row, its title with a caption, and its chip. */
function row(at: number, y: number, height: number, chip = true): Elements {
	const title = { x: 952, y: y + 10, width: 367, height: 38 };
	const words = { text: `Pack box ${at}` };
	const pill = { x: 1330, y: y + 19, width: 83, height: 20 };
	return [
		item(`row${at} list div`, { x: 940, y, width: 485, height }),
		item(`title${at} row${at} div`, title, words),
		item(`t${at} title${at} text`, { ...title, height: 16 }, words),
		item(`caption${at} title${at} small`, { ...title, y: y + 32, height: 16 }, { text: 'Now' }),
		...(chip ? [item(`chip${at} row${at} span`, pill, { text: 'Waiting', painted: true })] : [])
	];
}

/**
 * A framed list as the plan of the Task Detail page measured it on 4 December: a painted box
 * with a border and round corners, and rows inside it that draw only a line below themselves, so
 * none of them counts as painted. Boxes are rounded outward: the first row's box starts on the
 * list's own border row, and each row's box ends on the first pixel row of the next.
 */
export function framedList(rows = 4, chips: boolean[] = []): Elements {
	const tops = [451, 509, 567, 624].slice(0, rows);
	const heights = [59, 59, 58, 58];
	const high = tops[rows - 1] + heights[rows - 1] + 1 - 450;
	const filled = { painted: true };
	return [
		item('panel - aside', { x: 921, y: 0, width: 519, height: 900 }, filled),
		item('heading panel h3', { x: 939, y: 422, width: 487, height: 17 }, { text: 'Boxes' }),
		item('list panel div', { x: 939, y: 450, width: 487, height: high }, filled),
		...tops.flatMap((y, at) => row(at + 1, y, heights[at], chips[at] ?? true))
	];
}

/** Three cards drawn alike in one line with 8 pixels between them, inside a box that draws nothing. */
export function spacedCards(): Elements {
	const box = (at: number) => ({ x: 100 + (at - 1) * 240, y: 200, width: 232, height: 104 });
	const card = (at: number) =>
		item(`card${at} cards button`, box(at), { text: `Card ${at}`, painted: true });
	return [
		item('page - main', { x: 0, y: 0, ...listBoard }),
		item('cards page div', { x: 100, y: 200, width: 712, height: 104 }),
		...[1, 2, 3].map(card)
	];
}

/** The size the browser fixture declares. */
export const listView = { width: 800, height: 600 };

/** The colours of the browser fixture: the page, the line of the list and its rows, a row's fill. */
export const listColours = {
	page: [242, 245, 250],
	line: [207, 214, 224],
	fill: [250, 252, 254]
} as const;

/**
 * The same list as a browser draws it: a border and 8 pixel round corners on the list, a line
 * below every row but the last, and nothing else of a frame on a row. Its boxes fall between
 * pixels, as boxes below text with a 1.4 line height do, so the first row's box takes in the
 * pixel row that draws the list's border.
 */
export const listArtboard = `<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>
* { box-sizing: border-box; margin: 0; }
body { background: #f2f5fa; color: #1a2330; font: 13px/18px sans-serif; letter-spacing: 0; }
.gap { height: 40.6px; }
.list { width: 487px; margin-left: 39px; border: 1px solid #cfd6e0; border-radius: 8px;
	background: #fafcfe; }
.row { display: flex; align-items: center; justify-content: space-between; height: 57.6px;
	padding: 0 12px; border-bottom: 1px solid #cfd6e0; }
.row:last-child { border-bottom: 0; }
.row small { display: block; font-size: 11px; color: #56606a; }
.chip { padding: 2px 9px; border-radius: 99px; background: #f3dde1; color: #a1181f; font-size: 11px; }
</style></head><body><div class="gap"></div><div class="list">
<div class="row"><div>Pack the first box<small>Asked 12 min ago</small></div><span class="chip">Waiting</span></div>
<div class="row"><div>Pack the second box<small>Started 14:31</small></div><span class="chip">Running</span></div>
<div class="row"><div>Pack the third box<small>Starts later</small></div><span class="chip">Queued</span></div>
<div class="row"><div>Pack the fourth box<small>Finished 14:20</small></div><span class="chip">Done</span></div>
</div></body></html>`;
