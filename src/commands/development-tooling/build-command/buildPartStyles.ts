// @harness-uid u_kw7hf3onif
import type { PartRows } from './buildPartRows.types';
import type { StyleFacts } from './part-tester/partStyle.types';
import type { StyleSource } from './buildPartStyles.types';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const kept = (facts: StyleFacts) => (Object.keys(facts).length ? facts : undefined);

/** The box facts of a style: what a painted element draws around its content. */
function boxOf({ width, height, background, border, radius, padding }: StyleFacts): StyleFacts {
	const drawn = { width, height, background, border, radius, padding };
	return Object.fromEntries(Object.entries(drawn).filter(([, value]) => value !== undefined));
}

/** The text facts of a style: how an element draws its own text. */
function textOf({ colour, fontSize, fontWeight }: StyleFacts = {}): StyleFacts {
	return colour === undefined ? {} : { colour, fontSize, fontWeight };
}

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
	return kept({ ...chipBox(id, source), ...textOf(looks.get(id)?.style) });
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
	const own = root === undefined ? undefined : source.looks.get(root)?.style;
	const told = new Set(own ? [root] : []);
	const rows = part.rows.map((row) => {
		const style = told.has(row.id) ? undefined : rowStyle(row.id, source);
		told.add(row.id);
		return style ? { ...row, look: { ...row.look, style } } : row;
	});
	return { ...part, rows, ...(own ? { style: { id: root, ...own } } : {}) };
}
