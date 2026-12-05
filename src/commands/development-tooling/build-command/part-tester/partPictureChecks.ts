// @harness-uid u_kw7hf3onif
import { paint, rgbGap } from './pictureColour';
import { contentFailures, sizeFailures } from './partPictureShape';
import { innerFailures } from './pictureInner';
import { pictureLimits as limits } from './pictureLimits';
import type { PictureFacts, PictureMeasure, PictureSaid, Rgb } from './partPicture.types';
import type { RowFailure } from './partTester.types';

const percent = (share: number) => `${Math.round(share * 100)}%`;
const asDrawn = 'as the design crop draws it';

/** The share of a picture's listed colours that look like one colour. */
const shareNear = (facts: PictureFacts, colour: PictureFacts['background']) =>
	facts.palette
		.filter((listed) => rgbGap(listed.rgb, colour) <= limits.nearColour)
		.reduce((sum, listed) => sum + listed.share, 0);

/** How far two shares of one colour may lie apart. */
const slack = (share: number) => Math.max(limits.areaSlack, limits.areaRatio * share);

/** Pure: the colour behind the content, which is what lies around the part when it has none. */
export function backgroundFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	if (rgbGap(design.background, built.background) <= limits.sameColour) return [];
	const own = `background ${paint(design.background)} behind the content, ${asDrawn}`;
	const none = `no background of its own: the design crop shows ${paint(design.background)} behind the part, the colour around it`;
	const seen = built.filled
		? `background ${paint(built.background)}`
		: `no background of its own: ${paint(built.background)} shows from behind the part`;
	return [[design.filled ? own : none, seen]];
}

/**
 * Pure: every colour that covers a good share of the design crop covers about that share of
 * the built part, and the built part paints no large colour the design does not have.
 */
export function areaFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const most = built.palette[0];
	const mostly = most ? `; the built part is mostly ${paint(most.rgb)}` : '';
	// The colour around the part shows in its round corners: the shape is judged on its own.
	const large = (facts: PictureFacts) =>
		facts.palette.filter(
			({ rgb, share }) =>
				share >= limits.areaShare &&
				!(facts.outside && rgbGap(rgb, facts.outside) <= limits.sameColour)
		);
	const wanted = large(design).flatMap(({ rgb }): PictureSaid[] => {
		const [drawn, seen] = [shareNear(design, rgb), shareNear(built, rgb)];
		if (Math.abs(drawn - seen) <= slack(drawn)) return [];
		return [
			[
				`${paint(rgb)} over ${percent(drawn)} of the part, as in the design crop`,
				`that colour over ${percent(seen)} of the built part${seen < drawn ? mostly : ''}`
			]
		];
	});
	const extra = large(built).flatMap(({ rgb }): PictureSaid[] => {
		const [drawn, seen] = [shareNear(design, rgb), shareNear(built, rgb)];
		const told = large(design).some((colour) => rgbGap(colour.rgb, rgb) <= limits.nearColour);
		if (told || seen - drawn <= slack(seen)) return [];
		return [
			[
				`no large area of ${paint(rgb)}: the design crop has it over ${percent(drawn)} of the part`,
				`over ${percent(seen)} of the built part`
			]
		];
	});
	return [...wanted.slice(0, limits.areasTold), ...extra.slice(0, limits.areasTold)];
}

const sideWords = (facts: PictureFacts) =>
	facts.frame.sides.length === 4 ? 'all four sides' : `the ${facts.frame.sides.join(' and ')}`;
const border = (facts: PictureFacts) =>
	facts.frame.colour && facts.frame.sides.length
		? `a border ${paint(facts.frame.colour)} on ${sideWords(facts)}`
		: 'no border line';
const corner = ({ frame }: PictureFacts) =>
	`${frame.corners} corners (radius about ${Math.round(frame.radius ?? 0)}px)`;

/** Pure: the border line along the part's edge and how its corners are cut. */
export function frameFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const said: PictureSaid[] = [];
	const [wanted, seen] = [design.frame, built.frame];
	const sides = wanted.sides.join() === seen.sides.join();
	const tint =
		wanted.colour && seen.colour && rgbGap(wanted.colour, seen.colour) > limits.lineColour;
	if (!sides || tint) said.push([`${border(design)}, ${asDrawn}`, border(built)]);
	if (wanted.radius === undefined || seen.radius === undefined) return said;
	const off = Math.abs(wanted.radius - seen.radius);
	const far = off > Math.max(limits.radiusPx, limits.radiusShare * wanted.radius);
	if (wanted.corners !== seen.corners || far)
		said.push([`${corner(design)}, ${asDrawn}`, corner(built)]);
	return said;
}

/**
 * Pure: how heavy the text and icons are: their contrast against the background summed up, as
 * pixels of full contrast. Another weight, size or colour of text changes it.
 */
export function inkFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const off = built.ink - design.ink;
	if (Math.abs(off) <= Math.max(limits.inkSlack, limits.inkRatio * design.ink)) return [];
	const more = `${Math.round((Math.abs(off) / Math.max(design.ink, 1)) * 100)}%`;
	return [
		[
			`text and icons as heavy as in the design crop: ${design.ink} pixels of full contrast against the background (within ${limits.inkRatio * 100}%)`,
			`${built.ink} pixels: ${more} ${off > 0 ? 'heavier (bolder, larger or darker)' : 'lighter (thinner, smaller or paler)'}`
		]
	];
}

/** Pure: the backstop: what the part draws, pixel by pixel, text a pixel or two off allowed. */
export function differenceFailures({ difference, where }: PictureMeasure): PictureSaid[] {
	if (difference <= limits.difference) return [];
	const place = where
		? `, mostly within ${where.width}x${where.height} px at ${where.x},${where.y} of the part`
		: '';
	return [
		[
			`what the built part draws (text, icons, lines) matches the design crop: at most ${percent(limits.difference)} of those pixels without a like pixel within 2px`,
			`${percent(difference)} without one${place}: another shape, size, weight, colour or place`
		]
	];
}

/**
 * Pure: what a person would say differs between the design crop and the built picture, each as
 * the measured design value and the built one: size, background, colour areas, border and
 * corners, where the content sits, in the part and in its one painted box when the contract
 * states that, how heavy it is, and the picture as a whole.
 */
export function pictureFailures(measure: PictureMeasure, row: string, viewport: string) {
	const { design, seen } = measure;
	const ground = backgroundFailures(design, seen);
	const said = [
		...sizeFailures(design, seen),
		...ground,
		...areaFailures(design, seen),
		...frameFailures(design, seen),
		...contentFailures(design, seen),
		...innerFailures(measure),
		// Contrast against another background is another measure: the background is told first.
		...(ground.length ? [] : inkFailures(design, seen)),
		...differenceFailures(measure)
	];
	return said.map(
		([expected, seen]): RowFailure => ({ row, check: 'picture', viewport, expected, seen })
	);
}

/** Pure: a part that must paint its own fill cannot pass when the page colour shows through. */
export function standaloneBackgroundFailure(
	design: PictureFacts,
	seen: Rgb,
	row: string,
	viewport: string
): RowFailure[] {
	if (rgbGap(design.background, seen) <= limits.sameColour) return [];
	const expected = `background ${paint(design.background)} behind the content, ${asDrawn}`;
	const found = `no background of its own: ${paint(seen)} shows from behind the part`;
	return [{ row, check: 'picture', viewport, expected, seen: found }];
}
