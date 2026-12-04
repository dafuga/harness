import type {
	PartPicture,
	Picture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { dab, flat, png, rounded } from './partPictureDraw';

/**
 * The sign-out footer of the Account Menu dialog (tracker drm77w, plan run-8DVA9o, part main-2)
 * as its pictures were measured: a 399x93 section on the surface colour with a line along its
 * top, holding one 351x44 button at 24,21 with a pink fill, a border and 10px corners. The
 * pictures are 399x97, with the part's box at 0,4, as the plan cut the crop.
 */
export const footer = {
	box: { x: 0, y: 4, width: 399, height: 93 },
	button: { x: 24, y: 21, width: 351, height: 44 },
	surface: [242, 245, 250] as Rgb,
	line: [207, 214, 224] as Rgb,
	pink: [243, 221, 225] as Rgb,
	edge: [205, 198, 162] as Rgb,
	ink: [161, 24, 31] as Rgb
};

/** Where one picture draws the icon and the label: left edge and width of each, and their top. */
export interface FooterContent {
	icon: [number, number];
	label: [number, number];
	top: number;
	height: number;
}

/** The approved design: icon and label centred in the button, 86x17 at 157,35 of the part. */
export const designed: FooterContent = { icon: [157, 15], label: [185, 58], top: 35, height: 17 };
/** The first build: centred as the design, the icon 2px larger: 92x18 at 154,34. */
export const centred: FooterContent = { icon: [154, 17], label: [186, 60], top: 34, height: 18 };
/** The rejected retry 3ac1b75142: the same block 115px to the left, 89x18 at 42,36. */
export const shifted: FooterContent = { icon: [42, 17], label: [72, 59], top: 36, height: 18 };

/** An icon as an outline and a label as upright strokes: drawn content, not a filled block. */
function draw(picture: Picture, { icon, label, top, height }: FooterContent) {
	const y = footer.box.y + top;
	const within = (from: number, wide: number) => (x: number, at: number) =>
		x >= from && x < from + wide && at >= y && at < y + height;
	const outline = (x: number, at: number) =>
		x < icon[0] + 2 || x >= icon[0] + icon[1] - 2 || at < y + 2 || at >= y + height - 2;
	dab(picture, footer.ink, (x, at) => within(...icon)(x, at) && outline(x, at));
	const stroke = (x: number) => (x - label[0]) % 4 < 2 || x >= label[0] + label[1] - 2;
	dab(picture, footer.ink, (x, at) => within(...label)(x, at) && stroke(x));
}

/** The footer with its icon and label where `content` has them; nothing in the button without. */
export function drawFooter(content?: FooterContent): PartPicture {
	const { box, button } = footer;
	const picture = flat(box.width, box.height + box.y, footer.surface);
	dab(picture, footer.line, (_, y) => y === box.y);
	const [left, top] = [box.x + button.x, box.y + button.y];
	dab(picture, footer.edge, rounded(left, top, [button.width, button.height], 10));
	const core = [button.width - 2, button.height - 2];
	dab(picture, footer.pink, rounded(left + 1, top + 1, core, 9));
	if (content) draw(picture, content);
	return { ...picture, box };
}

/** A picture as the PNG file a plan folder or the tester's browser holds. */
export function asPng({ width, height, data }: Picture): Buffer {
	const rows = Array.from({ length: height }, (_, y) => [
		0,
		...data.subarray(y * width * 4, (y + 1) * width * 4)
	]);
	return png(width, 6, rows);
}
