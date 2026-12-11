// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { pictureLimits as limits } from './pictureLimits';
import type { PictureFacts, PictureSaid } from './partPicture.types';

const roomSides = ['left of it', 'above it', 'right of it', 'below it'];
const faintSides = ['on the left', 'at the top', 'on the right', 'at the bottom'];
/** Faint pixels this far beyond the strong ones are the soft rim of a letter, no edge of their own. */
const rim = 1;

/** Pure: the room a picture shows around its part, in words; none said for a part that fills it. */
function roomWords(room: PictureFacts['room']): string {
	if (!room) return 'none';
	if (room.every((side) => side === room[0])) return `${room[0]}px on every side of it`;
	return room.flatMap((side, at) => (side > 0 ? [`${side}px ${roomSides[at]}`] : [])).join(', ');
}

/**
 * Pure: what a size row adds when the pictures show room around the part, as a plan crop and
 * the tester's own picture do: the sizes it names are the part's, and a picture file is larger.
 */
function roomNote(design: PictureFacts, built: PictureFacts): string {
	const [crop, shot] = [design.room, built.room];
	if (!crop && !shot) return '';
	const shown =
		crop?.join() === shot?.join()
			? `each picture also shows room around it (${roomWords(crop)})`
			: `the pictures also show room around it (design picture: ${roomWords(crop)}; built picture: ${roomWords(shot)})`;
	return `; these sizes are the part alone: ${shown}, so a picture file is larger than its part by that room`;
}

/** Pure: the part's own box against the design's: each side within 2px or 4%. */
export function sizeFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const near = (wanted: number, seen: number) =>
		Math.abs(wanted - seen) <= Math.max(limits.sizePx, limits.sizeShare * wanted);
	if (near(design.width, built.width) && near(design.height, built.height)) return [];
	return [
		[
			`the part ${design.width}x${design.height} px, the size the design crop draws it (each side within ${limits.sizePx}px or ${limits.sizeShare * 100}%)`,
			`${built.width}x${built.height} px${roomNote(design, built)}`
		]
	];
}

/**
 * Pure: a design's measurements with the size the plan's crop draws the part at. The design
 * may be this computer's render of the artboard, which draws the part at its own size here;
 * the built part's size is held against the plan's all the same, within the same limit.
 */
export const plannedSize = (
	design: PictureFacts,
	{ width, height }: { width: number; height: number }
): PictureFacts => ({ ...design, width, height });

/** Pure: two boxes inside a part lie alike: each place and size within 2px or 3% of the part. */
function alike(one: DesignBox, other: DesignBox, part: PictureFacts): boolean {
	const reach = (size: number) => Math.max(limits.contentPx, limits.contentShare * size);
	const near = (from: number, to: number, size: number) => Math.abs(from - to) <= reach(size);
	const across = near(one.x, other.x, part.width) && near(one.width, other.width, part.width);
	return across && near(one.y, other.y, part.height) && near(one.height, other.height, part.height);
}

/** How far a picture's faint pixels reach beyond its strong ones: left, top, right, bottom. */
function faintReach({ content, strong }: PictureFacts): number[] | undefined {
	if (!content || !strong) return undefined;
	const right = content.x + content.width - strong.x - strong.width;
	const bottom = content.y + content.height - strong.y - strong.height;
	return [strong.x - content.x, strong.y - content.y, right, bottom];
}

/**
 * Pure: the sides where one picture draws a faint edge the other does not, such as the soft
 * shadow of a selected pill: it stretches the content box though no text or icon moved.
 */
function faintEdges(design: PictureFacts, built: PictureFacts): string[] {
	const [wanted, seen] = [faintReach(design), faintReach(built)];
	if (!wanted || !seen) return [];
	const off = faintSides
		.map((side, at) => ({ side, drawn: wanted[at], here: seen[at] }))
		.filter(({ drawn, here }) => Math.abs(drawn - here) > rim);
	const lone = (edges: string[], where: string) =>
		edges.length ? [`a faint edge or shadow (${edges.join(', ')}) is in ${where}`] : [];
	const crop = off.filter(({ here }) => here <= rim).map((edge) => `${edge.drawn}px ${edge.side}`);
	const part = off.filter(({ drawn }) => drawn <= rim).map((edge) => `${edge.here}px ${edge.side}`);
	const both = off.filter(({ drawn, here }) => drawn > rim && here > rim);
	return [
		...lone(crop, 'the design crop and not in the built part'),
		...lone(part, 'the built part and not in the design crop'),
		...both.map(
			({ side, drawn, here }) =>
				`the faint edge or shadow ${side} is ${drawn}px in the design crop and ${here}px in the built part`
		)
	];
}

/**
 * Pure: what a content row adds of faint edges: the sides where one picture has one the other
 * has not, and that nothing strongly contrasting moved when its box lies as the design's does.
 */
function faintNote(design: PictureFacts, built: PictureFacts): string {
	const edges = faintEdges(design, built);
	if (!edges.length) return '';
	const kept = design.strong && built.strong && alike(design.strong, built.strong, design);
	const still = 'the strongly contrasting pixels are where the design crop has them';
	return `: ${[...edges, ...(kept ? [still] : [])].join('; ')}`;
}

const boxWords = (box: DesignBox) => `${box.width}x${box.height} px at ${box.x},${box.y}`;
/** One picture's content in words: the box around all of it, then its strong pixels alone. */
function contentWords({ content, strong }: PictureFacts, note = ''): [string, string] {
	if (!content) return ['nothing drawn on the background', ''];
	const plain = strong
		? `the strongly contrasting pixels alone${note} ${boxWords(strong)}`
		: 'nothing strongly contrasting';
	return [`${boxWords(content)} from its top left corner`, `; ${plain}`];
}

/**
 * Pure: where the content sits inside the part, and the box it takes: the box around everything
 * drawn that is not background, faint shadows included. The box around the strongly contrasting
 * pixels is named beside it, and a faint edge only one picture draws is said to be that, so a
 * shadow does not read as text that moved. What fails the row is unchanged: the first box.
 */
export function contentFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const [wanted, seen] = [design.content, built.content];
	if (!wanted && !seen) return [];
	if (wanted && seen && alike(wanted, seen, design)) return [];
	const [box, plain] = contentWords(design, ' (no faint edge or shadow)');
	const what =
		'text and icons, lines and faint shadows: the box around everything drawn that is not background';
	return [
		[
			`the content (${what}) ${box}, as in the design crop${plain}`,
			`${contentWords(built).join('')}${faintNote(design, built)}`
		]
	];
}
