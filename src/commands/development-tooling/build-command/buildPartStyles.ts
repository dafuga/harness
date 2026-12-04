// @harness-uid u_kw7hf3onif
import type { DesignElement, PartRows } from './buildPartRows.types';
import type { StyleFacts } from './part-tester/partStyle.types';
import type { StyleSource } from './buildPartStyles.types';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const kept = (facts: StyleFacts) => (Object.keys(facts).length ? facts : undefined);
const given = (facts: StyleFacts): StyleFacts =>
	Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined));
const hasDashed = (border?: StyleFacts['border']) =>
	Boolean(
		border &&
		('line' in border
			? border.line === 'dashed'
			: Object.values(border).some((edge) => edge?.line === 'dashed'))
	);

/** The nearest painted surface behind a part's crop root, when the root itself is transparent. */
function inheritedBackground(root: string, { looks, tree, gone }: StyleSource): string | undefined {
	const start = tree.byId.get(root)?.parent;
	for (let at = start ? tree.byId.get(start) : undefined; at; at = tree.byId.get(at.parent)) {
		if (gone.has(at.id)) return undefined;
		const background = looks.get(at.id)?.style?.background;
		if (background) return background;
	}
	return undefined;
}

/** The box facts of a style: what a painted element draws around its content. */
function boxOf(style: StyleFacts): StyleFacts {
	const { width, height, background, border, radius, padding, fragments } = style;
	return given({ width, height, background, border, radius, padding, fragments });
}

/** The text facts of a style: how an element draws its own text, its typography as numbers. */
function textOf(style: StyleFacts = {}): StyleFacts {
	const { colour, fontSize, fontWeight, letterSpacing, lineHeight } = style;
	return colour === undefined
		? {}
		: given({ colour, fontSize, fontWeight, letterSpacing, lineHeight });
}

/** What a field draws beyond its box: its placeholder's colour, its ring, a focused one's outline. */
function fieldOf({ placeholder, ring, outline }: StyleFacts = {}): StyleFacts {
	const drawn = { ...(placeholder ? { placeholder } : {}), ...(ring ? { ring } : {}) };
	return { ...drawn, ...(outline ? { outline } : {}) };
}

const isHeading = ({ tag, role }: DesignElement) => /^h[1-6]$/.test(tag) || role === 'heading';

/** The box an element paints, or that of a box around the same words and no others; a moved box ends it. */
function chipBox(id: string, { looks, tree, gone }: StyleSource): StyleFacts {
	const words = (at: string) =>
		tidy(
			tree
				.under(at)
				.map((inside) => inside.text)
				.join(' ')
		);
	const own = words(id);
	for (let at = tree.byId.get(id); at; at = tree.byId.get(at.parent)) {
		const other = at.id !== id && (!own || words(at.id) !== own);
		if (gone.has(at.id) || other) break;
		const style = looks.get(at.id)?.style;
		if (style?.width !== undefined) return boxOf(style);
		if (isHeading(at)) break;
	}
	return {};
}

/**
 * The style behind one row. A loose text run is drawn by the element it lies in: it takes that
 * element's text facts and no box. An element takes its own text facts, and the box it paints
 * or that of a chip around its words.
 */
function rowStyle(id: string, source: StyleSource): StyleFacts | undefined {
	const element = source.tree.byId.get(id);
	if (!element) return undefined;
	const { looks } = source;
	if (element.tag === 'text') return kept(textOf(looks.get(element.parent)?.style));
	const own = looks.get(id)?.style;
	return kept({ ...chipBox(id, source), ...textOf(own), ...fieldOf(own) });
}

/** The crop root's own style, taking its nearest painted ancestor surface when a solid box is transparent. */
function cropRootStyle(root: string | undefined, source: StyleSource) {
	const own = root === undefined ? undefined : source.looks.get(root)?.style;
	if (!root || !own) return undefined;
	const needsSurface = own.width !== undefined && !own.background && !hasDashed(own.border);
	const background = needsSurface ? inheritedBackground(root, source) : undefined;
	return { id: root, ...own, ...(background ? { background } : {}) };
}

/**
 * Pure: one part's rows with the style facts of the approved artboard. A part cropped at one
 * element gets that element's style as its own; a part cropped at several, or at none, has no
 * one box to compare. Each design element is told once: on the part when it is the crop root,
 * else on the first row read from it.
 */
export function partStyles<Part extends PartRows>(
	part: Part,
	roots: string[],
	source: StyleSource
): Part {
	const [root] = roots.length === 1 ? roots : [];
	const style = cropRootStyle(root, source);
	const told = new Set(style ? [style.id] : []);
	const rows = part.rows.map((row) => {
		const found = told.has(row.id) ? undefined : rowStyle(row.id, source);
		told.add(row.id);
		return found ? { ...row, look: { ...row.look, style: found } } : row;
	});
	return { ...part, rows, ...(style ? { style } : {}) };
}
