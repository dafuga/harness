// @harness-uid u_kw7hf3onif
import type { designTree } from './buildDesignTree';
import type { DesignElement, PartMark, PartSurface } from './buildPartRows.types';
import type { ElementLooks as Looks } from './designLook.types';
import type { StyleFacts } from './part-tester/partStyle.types';

/** What the boxes and marks of one part are read from: the artboard's looks, its tree, the part. */
export interface BoxSource {
	looks: Looks;
	tree: ReturnType<typeof designTree>;
	/** The elements of the part's crop roots; none for the page. */
	roots: string[];
	/** The design elements of the part's rows. */
	rows: string[];
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const worded = /[\p{L}\p{N}]/u;
const given = (facts: StyleFacts): StyleFacts =>
	Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined));

/** What a painted element draws around its content; nothing when it paints no box. */
function paintOf(style?: StyleFacts): StyleFacts | undefined {
	if (style?.width === undefined) return undefined;
	const { width, height, background, border, radius, padding } = style;
	return given({ width, height, background, border, radius, padding });
}

/** The first background painted behind an element: by an ancestor up to the crop root, no further. */
function groundOf(id: string, { looks, tree, roots }: BoxSource): string | undefined {
	const start = tree.byId.get(id)?.parent;
	for (let at = start ? tree.byId.get(start) : undefined; at; at = tree.byId.get(at.parent)) {
		const background = looks.get(at.id)?.style?.background;
		if (background) return background;
		if (roots.includes(at.id)) return undefined;
	}
	return undefined;
}

/** The rows of the part an element holds. */
const heldRows = (id: string, { tree, rows }: BoxSource) =>
	rows.filter((row) => tree.inside(new Set([id]), row));

/** A box told on its own: no single crop root (told as the part) and no row (told as the row). */
const ownBox = (id: string, source: BoxSource) =>
	!(source.roots.length === 1 && source.roots[0] === id) && !source.rows.includes(id);

/** A painted box with its style, and the colour behind it when it paints no background. */
function styledBox(element: DesignElement, source: BoxSource): PartSurface {
	const box = { id: element.id, box: element.rect, rows: heldRows(element.id, source) };
	const style = ownBox(element.id, source)
		? paintOf(source.looks.get(element.id)?.style)
		: undefined;
	if (!style) return box;
	const ground = style.background ? undefined : groundOf(element.id, source);
	return { ...box, style, ...(ground ? { ground } : {}) };
}

/** The boxes with a border on three sides or more, or a shadow, around two or more of the rows. */
export function partSurfaces(within: DesignElement[], source: BoxSource): PartSurface[] {
	return within
		.filter((element) => source.looks.get(element.id)?.surface)
		.map((element) => styledBox(element, source))
		.filter((surface) => surface.rows.length > 1);
}

/**
 * The boxes that only fill, or draw a line on one or two sides, behind two or more of the rows,
 * such as the head of a table or a row with a line above it. A fill the colour of what lies
 * behind it, with no line, paints nothing a person sees.
 */
export function partBands(within: DesignElement[], source: BoxSource): PartSurface[] {
	return within.flatMap((element) => {
		const look = source.looks.get(element.id);
		if (look?.surface || !ownBox(element.id, source)) return [];
		const style = paintOf(look?.style);
		if (!style || heldRows(element.id, source).length < 2) return [];
		if (!style.border && style.background === groundOf(element.id, source)) return [];
		const band = styledBox(element, source);
		return band.style ? [band] : [];
	});
}

/** The characters drawn as text that are no word: a separator, an arrow, a dot; never a row. */
export function partMarks(within: DesignElement[], source: BoxSource): PartMark[] {
	return within.flatMap(({ id, tag, text, rect }) => {
		const value = tag === 'text' ? '' : tidy(text);
		if (!value || worded.test(value) || source.rows.includes(id)) return [];
		const { colour, fontSize, fontWeight } = source.looks.get(id)?.style ?? {};
		if (!colour) return [];
		return [{ id, value, box: rect, style: given({ colour, fontSize, fontWeight }) }];
	});
}
