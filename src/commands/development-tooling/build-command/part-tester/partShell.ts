// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { dominant, tones } from './pictureColour';
import { pictureLimits as limits } from './pictureLimits';
import type { PartPicture } from './partPicture.types';
import type { ShellPlace } from './partShell.types';
import type {
	PartHtml,
	PartJudgeInput,
	PartRenderer,
	PartReport,
	RowFailure
} from './partTester.types';
import type { PageSight } from './partVisibility.types';

/** The attribute of the placeholder child the tester passes a layout: the page finds it by this. */
export const slotMark = 'data-layout-slot';

const inside = (box: DesignBox, around: DesignBox) => ({
	...box,
	...{ x: box.x - around.x, y: box.y - around.y }
});

/** The box around two boxes. */
function boxAround(one: DesignBox, other: DesignBox): DesignBox {
	const [x, y] = [Math.min(one.x, other.x), Math.min(one.y, other.y)];
	const far = Math.max(one.x + one.width, other.x + other.width);
	const low = Math.max(one.y + one.height, other.y + other.height);
	return { x, y, width: far - x, height: low - y };
}

/** The part of one box that lies in another; none when they do not meet. */
function overlap(one: DesignBox, other: DesignBox): DesignBox | undefined {
	const [x, y] = [Math.max(one.x, other.x), Math.max(one.y, other.y)];
	const width = Math.min(one.x + one.width, other.x + other.width) - x;
	const height = Math.min(one.y + one.height, other.y + other.height) - y;
	return width > 0 && height > 0 ? { x, y, width, height } : undefined;
}

/** Inset from a frame's outer box to its content interior, keeping border and padding visible. */
function frameInset(style: PartJudgeInput['rows']['style']): [number, number, number, number] {
	const pad = style?.padding ?? [0, 0, 0, 0];
	const edge = style?.border ? 1 : 0;
	return [0, 1, 2, 3].map((i) => Math.max(4, (pad[i] ?? 0) + edge)) as [
		number,
		number,
		number,
		number
	];
}

/** A frame component with a design picture: pass a placeholder for its interior and mask its content. */
function framePlace(rows: PartJudgeInput['rows']): ShellPlace | undefined {
	if (!rows.picture || !rows.box || !rows.slots?.some((slot) => slot.frame)) return undefined;
	const [top, right, bottom, left] = frameInset(rows.style);
	const width = rows.box.width - right - left;
	const height = rows.box.height - top - bottom;
	if (width < 4 || height < 4) return undefined;
	const box = { x: rows.box.x + left, y: rows.box.y + top, width, height };
	return {
		shell: { name: 'card-content', box, from: 'derived' },
		around: rows.box,
		mask: { x: left, y: top, width, height }
	};
}

/**
 * Pure: how a layout part with a content slot (or a pictured frame component) is judged; nothing
 * for any other part. A layout is rendered as the shell around its own region and its slot; a
 * frame component receives a placeholder of its padded interior and leaves that interior out of
 * the picture proof so its border, corners and background are judged cleanly.
 */
export function shellOf({ layout, rows }: Pick<PartJudgeInput, 'layout' | 'rows'>) {
	const { shell, box } = rows;
	if (!layout || !shell || !box) return framePlace(rows);
	const around = boxAround(box, shell.box);
	const cut = overlap(box, shell.box);
	const larger = around.width !== box.width || around.height !== box.height;
	const place: ShellPlace = { shell, around };
	if (larger) place.own = inside(box, around);
	if (cut) place.mask = inside(cut, box);
	return place;
}

/**
 * Pure: the child a layout is passed: a dashed placeholder of the slot's design size, named for
 * the slot. Its name is drawn, not text, and its line is no border: it is no row, text or fill
 * of the layout.
 */
export const placeholder = ({ shell }: ShellPlace) =>
	`<div ${slotMark}="${shell.name}" style="box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:${shell.box.width}px;height:${shell.box.height}px;outline:2px dashed #7a8699;outline-offset:-10px;font:600 14px/20px sans-serif;color:#7a8699"><style>[${slotMark}]::before{content:attr(${slotMark})}</style></div>`;

/** The part's markup with the placeholder passed as its `children`, when it is a shell. */
export const shellHtml = (
	place: ShellPlace | undefined,
	html: PartHtml,
	snippet: PartRenderer['snippet']
): PartHtml =>
	place ? (props) => html({ children: snippet(placeholder(place)), ...props }) : html;

const near = (seen: number, wanted: number, size: number) =>
	Math.abs(seen - wanted) <= Math.max(limits.sizePx, limits.sizeShare * size);

/** Pure: where the placeholder was seen, on the artboard the shell's box is measured in. */
function seenSlot({ built, slot }: PageSight, around: DesignBox): DesignBox | undefined {
	if (!built || !slot) return undefined;
	return {
		x: Math.round(slot[0] - built[0]) + around.x,
		y: Math.round(slot[1] - built[1]) + around.y,
		width: Math.round(slot[2] - slot[0]),
		height: Math.round(slot[3] - slot[1])
	};
}

const fits = (seen: DesignBox, box: DesignBox) =>
	near(seen.x, box.x, box.width) &&
	near(seen.y, box.y, box.height) &&
	near(seen.width, box.width, box.width) &&
	near(seen.height, box.height, box.height);

/**
 * Pure: a layout must render the placeholder child, at the slot's box: each side within the
 * size limit of the picture proof. What was seen of the slot goes into the report.
 */
export function shellFailures(
	input: Pick<PartJudgeInput, 'layout' | 'rows'>,
	sight: PageSight,
	viewport: string,
	report: PartReport
): RowFailure[] {
	const place = shellOf(input);
	if (!place) return [];
	const { shell, around } = place;
	const { box } = shell;
	const seen = seenSlot(sight, around);
	report.shell = { ...shell, ...(seen ? { seen } : {}) };
	if (seen && fits(seen, box)) return [];
	const size = `${box.width}x${box.height} px at ${box.x},${box.y}`;
	return [
		{
			...{ row: `slot:${shell.name}`, check: 'slot', viewport },
			expected: `the placeholder child passed as \`children\` fills the ${shell.name} slot: ${size} on the artboard (each side within 2px or 4%)`,
			seen: seen
				? `${seen.width}x${seen.height} px at ${seen.x},${seen.y}`
				: 'no placeholder in the page: the layout does not render its children'
		}
	];
}

/** Strips of the part's own box outside its slot, so masking uses the layout's own surface colour. */
function unmaskedAreas(box: DesignBox, cut: DesignBox): DesignBox[] {
	const [right, bottom] = [box.x + box.width, box.y + box.height];
	const [cutRight, cutBottom] = [cut.x + cut.width, cut.y + cut.height];
	return [
		{ x: box.x, y: box.y, width: box.width, height: cut.y - box.y },
		{ x: box.x, y: cutBottom, width: box.width, height: bottom - cutBottom },
		{ x: box.x, y: cut.y, width: cut.x - box.x, height: cut.height },
		{ x: cutRight, y: cut.y, width: right - cutRight, height: cut.height }
	].filter((strip) => strip.width > 0 && strip.height > 0);
}

/**
 * Pure: two pictures of a part with its slot left out of both: the area is painted the colour
 * the design has most outside its slot (else inside it), so neither a plan's slot placeholder
 * nor the tester's dashed placeholder enters the comparison or changes the measured background.
 */
export function maskSlot(mask: DesignBox | undefined, pictures: PartPicture[]): PartPicture[] {
	if (!mask) return pictures;
	const area = (picture: PartPicture) =>
		overlap(
			{ ...mask, x: picture.box.x + mask.x, y: picture.box.y + mask.y },
			{ x: 0, y: 0, width: picture.width, height: picture.height }
		);
	const [design] = pictures;
	const first = area(design);
	const own = first ? unmaskedAreas(design.box, first) : [];
	const colour = first && dominant(tones(design, own.length ? own : [first]));
	if (!colour) return pictures;
	return pictures.map((picture) => {
		const data = new Uint8Array(picture.data);
		const at = area(picture);
		for (let y = at?.y ?? 0; at && y < at.y + at.height; y++)
			for (let x = at.x; x < at.x + at.width; x++)
				data.set([...colour, 255], (y * picture.width + x) * 4);
		return { ...picture, data };
	});
}
