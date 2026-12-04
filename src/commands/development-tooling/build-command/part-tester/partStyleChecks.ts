// @harness-uid u_kw7hf3onif
import type { ContractRow, PartRows } from '../buildPartRows.types';
import { rowLabel } from './partOrder';
import type { StyleEdge, StyleFacts, StyleMiss } from './partStyle.types';
import { borderSides, borderWords, paddingWords, radiusWords } from './partStyleWords';
import { outlineWords, ringWords, weightWords } from './partStyleWords';
import type { RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const most = 12;
/** Colours agree when every channel is within 6 of 255: tokens round, anti-aliasing does not apply. */
const colourGap = 6;
const channels = (colour: string) => (colour.match(/\d+/g) ?? []).map(Number);

/** Pure: two colours a person cannot tell apart: each channel within 6 of 255. */
export const sameColour = (one: string, other: string) =>
	channels(one).every((part, at) => Math.abs(part - channels(other)[at]) <= colourGap);

const sameEdge = (one?: StyleEdge, other?: StyleEdge) =>
	one && other
		? Math.abs(one.width - other.width) <= 1 &&
			one.line === other.line &&
			sameColour(one.colour, other.colour)
		: one === other;

/** A fill a person sees: anything but none, and anything but white where the design fills nothing. */
const filled = (colour?: string) => Boolean(colour) && channels(colour!).some((part) => part < 249);

function backgroundMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const seen = built.background ? `background ${built.background}` : 'no background';
	if (design.background)
		return built.background && sameColour(design.background, built.background)
			? undefined
			: [`background ${design.background}`, seen];
	return filled(built.background) ? ['no background fill', seen] : undefined;
}

function borderMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const [wanted, drawn] = [borderSides(design.border), borderSides(built.border)];
	const same = (['top', 'right', 'bottom', 'left'] as const).every((side) =>
		sameEdge(wanted[side], drawn[side])
	);
	return same ? undefined : [borderWords(design.border), borderWords(built.border)];
}

/** A pill, or a radius within 2px of half the height: a person sees the same round end. */
const pillish = ({ radius, height = Infinity }: StyleFacts) =>
	radius === 'pill' || (radius ?? 0) >= height / 2 - 2;

/** Square, pill, or rounded within 2px: the three corners a person tells apart. */
function radiusMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const [wanted, drawn] = [design.radius, built.radius];
	const pill = wanted === 'pill' || drawn === 'pill';
	const same = pill
		? pillish(design) && pillish(built)
		: Math.abs(Number(wanted ?? 0) - Number(drawn ?? 0)) <= 2;
	return same ? undefined : [radiusWords(wanted), radiusWords(drawn)];
}

function paddingMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const [wanted, drawn] = [design.padding ?? [0, 0, 0, 0], built.padding ?? [0, 0, 0, 0]];
	if (wanted.every((side, at) => Math.abs(side - drawn[at]) <= 2)) return undefined;
	return [paddingWords(wanted), paddingWords(drawn)];
}

/** A painted box is the design's size within 2px or 4 percent, whichever is more. */
function sizeMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const near = (wanted = 0, drawn = 0) => Math.abs(wanted - drawn) <= Math.max(2, wanted * 0.04);
	if (near(design.width, built.width) && near(design.height, built.height)) return undefined;
	return [`${design.width}x${design.height}px`, `${built.width}x${built.height}px`];
}

function textMisses(design: StyleFacts, built: StyleFacts): (StyleMiss | undefined)[] {
	const { colour, fontSize, fontWeight } = design;
	const bold = (weight: number) => weight >= 600;
	return [
		colour && built.colour && !sameColour(colour, built.colour)
			? [`text colour ${colour}`, `text colour ${built.colour}`]
			: undefined,
		fontSize && built.fontSize && Math.abs(fontSize - built.fontSize) > 1
			? [`text size ${fontSize}px`, `text size ${built.fontSize}px`]
			: undefined,
		fontWeight && built.fontWeight && bold(fontWeight) !== bold(built.fontWeight)
			? [
					`${weightWords(fontWeight)} text (${fontWeight})`,
					`${weightWords(built.fontWeight)} text (${built.fontWeight})`
				]
			: undefined
	];
}

/**
 * A field: the colour of its placeholder, as text is judged, and its ring: there, the design's
 * width within 1px and its colour. Both are computed styles on either side, so no reach for
 * anti-aliasing applies. A contract that names neither judges neither.
 */
function placeholderMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const [wanted, drawn] = [design.placeholder, built.placeholder];
	if (!wanted || (drawn && sameColour(wanted, drawn))) return undefined;
	const seen = drawn ? `placeholder colour ${drawn}` : 'no placeholder shown';
	return [`placeholder colour ${wanted}`, seen];
}

/**
 * A field the design draws focused: an outline where the design has one and none where it has
 * none; a browser draws its own around a focused field unless the part takes it away. Its width
 * and colour are a browser's and are not judged.
 */
function outlineMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	if (!design.outline) return undefined;
	const [wanted, drawn] = [outlineWords(design.outline), outlineWords(built.outline)];
	return (wanted === 'no outline') === (drawn === 'no outline') ? undefined : [wanted, drawn];
}

function ringMiss(design: StyleFacts, built: StyleFacts): StyleMiss | undefined {
	const [wanted, drawn] = [design.ring, built.ring];
	if (!wanted) return undefined;
	const same = drawn && Math.abs(wanted.width - drawn.width) <= 1;
	return same && sameColour(wanted.colour, drawn.colour)
		? undefined
		: [ringWords(wanted), ringWords(drawn)];
}

/**
 * Pure: every property one built element draws differently from its design element. A box the
 * design paints is compared on its background, border, corners, padding and size; where the
 * built part paints no box, its missing background and border say so and the rest is left out.
 * A box the design does not paint must not be filled or bordered. Text is compared on colour,
 * size within 1px, and weight as bold (600 or more) against regular: weights in between are
 * what one font file draws for both, and a person does not tell 400 from 500. `sized` false
 * leaves the size out: that of a reused component follows from the content it is given.
 */
export function styleMisses(design: StyleFacts, built: StyleFacts, sized = true): StyleMiss[] {
	const both = design.width !== undefined && built.width !== undefined;
	const boxed = [radiusMiss, paddingMiss, ...(sized ? [sizeMiss] : [])];
	const box = [
		backgroundMiss(design, built),
		borderMiss(design, built),
		...(both ? boxed.map((miss) => miss(design, built)) : [])
	];
	const field = [
		placeholderMiss(design, built),
		ringMiss(design, built),
		outlineMiss(design, built)
	];
	const all = [...box, ...textMisses(design, built), ...field];
	return all.filter((miss): miss is StyleMiss => Boolean(miss));
}

/** A row the page shows exactly once: only such a row stands for its design element. */
const once = (sight: PageSight, index: number) =>
	sight.rows[index].ok && sight.rows[index].count === 1;

const said = (label: string, misses: StyleMiss[]) => ({
	expected: `${misses.map(([wanted]) => wanted).join(', ')}, as the design draws ${label}`,
	seen: misses.map(([, seen]) => seen).join(', ')
});

/**
 * Pure: the style of the example render against the approved artboard: the part's root, then
 * each design element behind a row the page shows exactly once. One failed check names every
 * property an element draws differently, the design's value and the built one. Only what the
 * contract stage read is judged.
 */
export function styleFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	const failures: RowFailure[] = [];
	const judged = new Set<string>();
	// A reused component judged on its own rows: the size of its root follows from its content.
	const unsized = wanted.own ? wanted.style?.id : undefined;
	const built = (id: string) => {
		const at = wanted.rows.findIndex((row, index) => row.id === id && once(sight, index));
		return at < 0 ? undefined : sight.rows[at].style;
	};
	const judge = (id: string, label: string, design: StyleFacts, seen?: StyleFacts | null) => {
		if (judged.has(id) || !seen) return;
		judged.add(id);
		const misses = styleMisses(design, seen, id !== unsized);
		if (misses.length) failures.push({ row: id, check: 'style', viewport, ...said(label, misses) });
	};
	if (wanted.style && sight.root !== undefined) {
		const { id, ...design } = wanted.style;
		judge(id, `this part (${id})`, design, { ...built(id), ...sight.root });
	}
	wanted.rows.forEach((row: ContractRow, index) => {
		const design = row.look?.style;
		if (design && once(sight, index)) judge(row.id, rowLabel(row), design, sight.rows[index].style);
	});
	return failures.slice(0, most);
}
