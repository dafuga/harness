// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { nearShare, rgbGap, tones } from './pictureColour';
import { contentGap, pictureContent } from './pictureFacts';
import { backgroundColour, pictureFrame } from './pictureFrame';
import { pictureLimits as limits } from './pictureLimits';
import type {
	InnerContent,
	PartPicture,
	PictureFacts,
	PictureMeasure,
	PictureSaid
} from './partPicture.types';

/**
 * A part's content is one painted box when the fill just inside its edges covers this share of
 * it. Measured on the kept pictures of 180 parts: the one button of a section covers 91%, the
 * fill of two buttons side by side or of a field with a hint under it at most 64%, and the
 * darkest stroke of a short label, which is no fill at all, at most 30%.
 */
export const paintedShare = 0.75;

/**
 * Pure: where the text and icons of a part sit inside its one painted box, both boxes from the
 * part's top left corner. The content box of a picture is the box around everything drawn on
 * the part's background: for a section that holds one filled button that is the button, and
 * what the button holds was never located. This looks inside it, with the same measure: the box
 * around everything drawn on the fill, clear of its border line and round corners. Nothing for
 * content drawn straight on the part's background, for several boxes, or for an empty one.
 */
export function innerContent(
	picture: PartPicture,
	{ background, content }: Pick<PictureFacts, 'background' | 'content'>
): InnerContent | undefined {
	if (!content) return undefined;
	const box = { ...content, x: picture.box.x + content.x, y: picture.box.y + content.y };
	const held: PartPicture = { ...picture, box };
	const fill = backgroundColour(held);
	// The colour just inside the content box is itself content: a fill, not the background.
	if (rgbGap(fill, background) <= contentGap) return undefined;
	if (nearShare(tones(held, [box]), fill, limits.nearColour) < paintedShare) return undefined;
	const drawn = pictureContent(held, fill, pictureFrame(held, fill, background)).content;
	if (!drawn) return undefined;
	return { box: content, content: { ...drawn, x: content.x + drawn.x, y: content.y + drawn.y } };
}

const gaps = ({ box, content }: InnerContent) => [
	content.x - box.x,
	box.x + box.width - content.x - content.width
];

/** Pure: the side of its painted box the content is drawn at: gaps within 6% are centred. */
export function innerSide(inner: InnerContent): 'left-aligned' | 'centred' | 'right-aligned' {
	const [left, right] = gaps(inner);
	if (Math.abs(left - right) <= Math.max(4, 0.06 * inner.box.width)) return 'centred';
	return left < right ? 'left-aligned' : 'right-aligned';
}

/** Pure: that place in words: the block, its alignment and the fill on each side of it. */
export function innerWords(inner: InnerContent): string {
	const { width, height, x, y } = inner.content;
	const [left, right] = gaps(inner);
	return `${width}x${height} px at ${x},${y} of the part: ${innerSide(inner)} in the box (${left}px of it left of them, ${right}px right)`;
}

/** Pure: how far an edge of that content may lie from the design's, across and down. */
export const innerReach = ({ width, height }: Pick<DesignBox, 'width' | 'height'>) =>
	[width, height].map((size) => Math.max(limits.contentPx, limits.contentShare * size));

/**
 * Pure: what the picture proof records of that place: the fact the contract states and where
 * the built picture has it. Nothing for a contract without the fact: it is judged as before.
 */
export function innerMeasure(
	design: InnerContent | undefined,
	built: PartPicture,
	facts: PictureFacts
): Pick<PictureMeasure, 'inner'> {
	if (!design) return {};
	const seen = innerContent(built, facts);
	return { inner: { design, ...(seen ? { seen } : {}) } };
}

/**
 * Pure: content that moved inside its painted box: each edge of the block within 2px or 3% of
 * the part's size of where the contract has it, the limits of the content box itself. A built
 * part that draws no such box is not told here: its content box, colours or rows already differ.
 */
export function innerFailures({ inner, design }: PictureMeasure): PictureSaid[] {
	if (!inner?.seen) return [];
	const [wanted, seen] = [inner.design.content, inner.seen.content];
	const [across, down] = innerReach(design);
	const off = (from: number, to: number, reach: number) => Math.abs(from - to) > reach;
	const moved =
		off(wanted.x, seen.x, across) ||
		off(wanted.x + wanted.width, seen.x + seen.width, across) ||
		off(wanted.y, seen.y, down) ||
		off(wanted.y + wanted.height, seen.y + seen.height, down);
	if (!moved) return [];
	const rule = `each edge within ${limits.contentPx}px or ${limits.contentShare * 100}% of the part`;
	return [
		[
			`the text and icons of the painted box ${innerWords(inner.design)}, as the design crop draws them (${rule})`,
			innerWords(inner.seen)
		]
	];
}
