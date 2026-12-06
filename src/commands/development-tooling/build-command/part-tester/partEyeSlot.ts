// @harness-uid u_kw7hf3onif
import type { DesignBox, PartSlot } from '../buildPartRows.types';
import type { EyePair } from './partEyeReview.types';
import type { Picture } from './partPicture.types';
import { boxAround } from './partShell';
import { slotMasks } from './partSlotFill';
import type { PartReport } from './partTester.types';
import { pngBytes } from './pngBytes';
import { pngPixels } from './pngPixels';

/** The one colour a slot is covered with in both pictures: a plain mid grey, fully opaque. */
const cover = [128, 128, 128, 255];
/** How far the design crop may be from the size of the part with its slot, in pixels. */
const slack = 2;
const zero: DesignBox = { x: 0, y: 0, width: 0, height: 0 };

const sized = ({ width, height }: { width: number; height: number }) => `${width}x${height} px`;
const near = (a: number, b: number) => Math.abs(a - b) <= slack;

/** What of a box on the artboard lies in a picture whose top left corner is the origin's. */
function inPicture(box: DesignBox, origin: DesignBox, picture: Picture): DesignBox | undefined {
	const [x, y] = [Math.round(box.x - origin.x), Math.round(box.y - origin.y)];
	const [left, top] = [Math.max(0, x), Math.max(0, y)];
	const right = Math.min(picture.width, x + Math.round(box.width));
	const bottom = Math.min(picture.height, y + Math.round(box.height));
	if (right <= left || bottom <= top) return undefined;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/** True when the covered boxes leave no pixel of the judged region outside them. */
function leavesNothing(bounds: DesignBox, boxes: DesignBox[]): boolean {
	const area = bounds.width * bounds.height;
	if (area <= 0) return true;
	const clipped = boxes
		.map((box) =>
			inPicture(box, bounds, { width: bounds.width, height: bounds.height, data: emptyData })
		)
		.filter((box): box is DesignBox => Boolean(box));
	if (clipped.reduce((sum, box) => sum + box.width * box.height, 0) < area) return false;
	if (clipped.length === 1) return true;
	const hit = new Uint8Array(area);
	for (const box of clipped)
		for (let y = box.y; y < box.y + box.height; y++)
			hit.fill(1, y * bounds.width + box.x, y * bounds.width + box.x + box.width);
	return hit.every((value) => value === 1);
}

const emptyData = new Uint8Array(0);
const wholePicture = (picture: Picture): DesignBox => ({
	x: 0,
	y: 0,
	width: picture.width,
	height: picture.height
});

/** Where a container's own box starts in both pictures, or throws when the crop does not fit it. */
function partOrigin(
	box: DesignBox,
	cropBox: DesignBox | undefined,
	design: Picture,
	why: (reason: string) => Error
): { x: number; y: number } {
	if (!cropBox) {
		if (!near(design.width, box.width) || !near(design.height, box.height))
			throw why(`the design crop is ${sized(design)}, not the ${sized(box)} of the part`);
		return { x: 0, y: 0 };
	}
	const fits =
		near(cropBox.width, box.width) &&
		near(cropBox.height, box.height) &&
		cropBox.x >= 0 &&
		cropBox.y >= 0 &&
		cropBox.x + cropBox.width <= design.width + slack &&
		cropBox.y + cropBox.height <= design.height + slack;
	if (!fits) throw why(`the design crop is ${sized(design)}, not the ${sized(box)} of the part`);
	return { x: cropBox.x, y: cropBox.y };
}

/** Where each container plan slot lies in the design crop and in the built picture. */
function planSlotPlaces(
	slots: PartSlot[],
	box: DesignBox,
	origin: { x: number; y: number },
	[design, built]: [Picture, Picture]
): { design: DesignBox[]; built: DesignBox[]; names: string[] } {
	const masks = slotMasks(slots, box);
	const pairs = slots.map((slot, index) => {
		const shifted = {
			...masks[index],
			x: origin.x + masks[index].x,
			y: origin.y + masks[index].y
		};
		const wanted = inPicture(shifted, zero, design);
		const seen = inPicture(shifted, zero, built);
		if (!wanted || !seen)
			throw new Error(`the ${slot.prop} slot cannot be covered: it lies outside the pictures`);
		return { wanted, seen, name: slot.prop };
	});
	return {
		design: pairs.map((item) => item.wanted),
		built: pairs.map((item) => item.seen),
		names: pairs.map((item) => item.name)
	};
}

/** Where a layout's shell slot lies in both pictures, and the part's top-left corner inside them. */
function shellSlotPlace(
	shell: NonNullable<PartReport['shell']>,
	box: DesignBox,
	[design, built]: [Picture, Picture],
	why: (reason: string) => Error
) {
	if (!shell.seen) throw why('the tester did not see it in the built part');
	const around = boxAround(box, shell.box);
	if (!near(design.width, around.width) || !near(design.height, around.height))
		throw why(
			`the design crop is ${sized(design)}, not the ${sized(around)} of the part with its slot`
		);
	const wanted = inPicture(shell.box, around, design);
	const seen = inPicture(shell.seen, around, built);
	if (!wanted || !seen) throw why('it lies outside the pictures');
	return {
		design: [wanted],
		built: [seen],
		names: [shell.name],
		origin: { x: box.x - around.x, y: box.y - around.y }
	};
}

const emptyPlaces = { design: [] as DesignBox[], built: [] as DesignBox[], names: [] as string[] };
const firstSlotName = (shell?: PartReport['shell'], slots?: PartSlot[]) =>
	shell?.name ?? slots?.[0]?.prop;

function fromPlanSlots(
	report: Pick<PartReport, 'slots' | 'picture'>,
	at: { box: DesignBox; origin?: { x: number; y: number } },
	pictures: [Picture, Picture],
	why: (reason: string) => Error
) {
	if (!report.slots?.length) return { ...emptyPlaces, origin: at.origin };
	const origin = at.origin ?? partOrigin(at.box, report.picture?.box, pictures[0], why);
	return { ...planSlotPlaces(report.slots, at.box, origin, pictures), origin };
}

function judgedRegion(
	picture: Picture,
	box: DesignBox,
	origin: { x: number; y: number } | undefined,
	hasShell: boolean
): DesignBox {
	if (hasShell || !origin) return wholePicture(picture);
	return inPicture({ ...box, x: origin.x, y: origin.y }, zero, picture) ?? wholePicture(picture);
}

/**
 * Pure: where a part's slots lie in its design crop and in its built picture — both a layout's
 * shell slot (where the rows have it in design, and where the tester saw its placeholder in built)
 * and a container's plan slots (at the same offset inside the part's box in both pictures). Throws
 * when any slot cannot be placed, or when covering them leaves nothing of a picture to judge: the
 * caller then lets the tier-1 fail stand.
 */
export function slotPlaces(
	{ shell, slots, advisory, picture }: Pick<PartReport, 'shell' | 'slots' | 'advisory' | 'picture'>,
	design: Picture,
	built: Picture
): { design: DesignBox[]; built: DesignBox[]; names: string[] } {
	const name = firstSlotName(shell, slots);
	const why = (reason: string) => new Error(`the ${name} slot cannot be covered: ${reason}`);
	if (!advisory?.design) throw why("the part's own box is not recorded");
	const fromShell = shell
		? shellSlotPlace(shell, advisory.design, [design, built], why)
		: { ...emptyPlaces, origin: undefined };
	const fromPlan = fromPlanSlots(
		{ slots, picture },
		{ box: advisory.design, origin: fromShell.origin },
		[design, built],
		why
	);
	const placed = {
		design: [...fromShell.design, ...fromPlan.design],
		built: [...fromShell.built, ...fromPlan.built],
		names: [...fromShell.names, ...fromPlan.names]
	};
	const designBounds = judgedRegion(design, advisory.design, fromPlan.origin, Boolean(shell));
	const builtBounds = judgedRegion(built, advisory.design, fromPlan.origin, Boolean(shell));
	if (leavesNothing(designBounds, placed.design) || leavesNothing(builtBounds, placed.built))
		throw why('it leaves nothing of a picture to judge');
	return placed;
}

/** A picture with each box painted the cover colour, as a PNG. */
function covered(picture: Picture, boxes: DesignBox[]): Buffer {
	const data = new Uint8Array(picture.data);
	for (const at of boxes) {
		const row = new Uint8Array(at.width * 4);
		for (let x = 0; x < at.width; x++) row.set(cover, x * 4);
		for (let y = at.y; y < at.y + at.height; y++) data.set(row, (y * picture.width + at.x) * 4);
	}
	return pngBytes({ ...picture, data });
}

/**
 * The picture pair as a reviewer is shown it. What a layout's shell slot or a container's plan
 * slots hold is not the part's own: each slot is covered with one plain grey box in both pictures,
 * and the pair names the covered slot(s) so that the instruction says what the box is. The pair of
 * any other part is returned as it is, byte for byte. Throws when any slot cannot be covered: the
 * review does not run on pictures that still show a stand-in.
 */
export function coverSlot(report: PartReport, pair: EyePair): EyePair {
	const { shell, slots } = report;
	if (!shell && !slots?.length) return pair;
	const first = shell?.name ?? slots?.[0]?.prop;
	const read = (bytes: Buffer, what: string) => {
		try {
			return pngPixels(bytes);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			throw new Error(`the ${first} slot cannot be covered: the ${what}: ${reason}`);
		}
	};
	const [design, built] = [read(pair.design, 'design crop'), read(pair.built, 'built picture')];
	const { design: wanted, built: seen, names } = slotPlaces(report, design, built);
	const named = names.length === 1 ? { slot: names[0] } : { slots: names };
	return { ...pair, design: covered(design, wanted), built: covered(built, seen), ...named };
}

/** Pure: how far a box moved, in the words a person reads: "76px lower, 11px further left". */
function moved(dx: number, dy: number): string {
	const down = dy > 0 ? `${dy}px lower` : `${-dy}px higher`;
	const across = dx > 0 ? `${dx}px further right` : `${-dx}px further left`;
	return [...(dy ? [down] : []), ...(dx ? [across] : [])].join(', ');
}

/**
 * Pure: why a layout's slot row is a real fault, from where the tester saw its placeholder:
 * the slot sits elsewhere in the part, or has another size, than the design has it, so what a
 * page puts in it moves; or the layout does not render it at all. Places are given from the
 * top left corner of the part with its slot. None when the report cannot tell.
 */
export function slotPlaceWhy({
	shell,
	advisory
}: Pick<PartReport, 'shell' | 'advisory'>): string | undefined {
	if (!shell) return undefined;
	if (!shell.seen) return `the layout does not render what it is given in the ${shell.name} slot`;
	if (!advisory?.design) return undefined;
	const around = boxAround(advisory.design, shell.box);
	const [want, seen] = [shell.box, shell.seen];
	const at = (box: DesignBox) => `${box.x - around.x},${box.y - around.y}`;
	const [dx, dy] = [seen.x - want.x, seen.y - want.y];
	const said: string[] = [];
	if (dx || dy)
		said.push(
			`sits at ${at(seen)} in the built part, the design has it at ${at(want)} (${moved(dx, dy)})`
		);
	if (seen.width !== want.width || seen.height !== want.height)
		said.push(`is ${sized(seen)} in the built part, the design has it ${sized(want)}`);
	if (!said.length) return undefined;
	return `the ${shell.name} slot ${said.join(' and ')}, so what a page puts in it moves`;
}
