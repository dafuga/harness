// @harness-uid u_kw7hf3onif
import { designTree } from './buildDesignTree';
import type {
	BuildRows,
	ContractRow,
	DesignBox,
	DesignElement,
	MovedElement,
	PartLookFacts,
	PartLookGap,
	PartPaint,
	PartRows
} from './buildPartRows.types';
import { withBoards } from './buildLayoutBoardRows';
import { partBands, partMarks, partSurfaces } from './buildPartBoxes';
import { partIcons, wordsOf } from './buildPartIcons';
import { partRegions } from './buildPartSlots';
import { partStyles } from './buildPartStyles';
import type { PartUsesInput } from './buildPartUses.types';
import type { DesignLooks, ElementLooks as Looks, MovedElements } from './designLook.types';
import { hueFamily, hueGap } from './part-tester/lookHue';
import type { FieldRead } from './part-tester/partStyle.types';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const place = (rect: DesignBox) => `${rect.x},${rect.y} ${rect.width}x${rect.height}`;

/** Pure: one moved element in words: where the plan has it and where the artboard draws it. */
export const movedWords = ({ id, plan, now }: MovedElement) =>
	now
		? `${id} is at ${place(plan)} in the plan and at ${place(now)} in the approved artboard as it renders now`
		: `the plan's ${id} is not in the approved artboard as it renders now`;
const area = (element: DesignElement) => element.rect.width * element.rect.height;

/**
 * The tokens behind an element: its own, or those of a box that holds its words and no others.
 * A box that moved ends the search: a box further out is not the chip.
 */
function chipPaint(
	id: string,
	looks: Looks,
	tree: ReturnType<typeof designTree>,
	gone: MovedElements
) {
	const words = wordsOf(tree, id);
	for (let at = tree.byId.get(id); at; at = tree.byId.get(at.parent)) {
		if (gone.has(at.id)) return undefined;
		if (at.id !== id && (!words || wordsOf(tree, at.id) !== words)) return undefined;
		const paint = looks.get(at.id)?.paint;
		if (paint?.length) return paint.slice(0, 3);
	}
	return undefined;
}
/**
 * A control row of a field as the artboard has it: the name its attributes give as the value (a
 * plan made before the two were kept apart joined name and placeholder into one), its
 * placeholder, and whether the artboard draws it with the focus in it.
 */
function fieldRow(row: ContractRow, field?: FieldRead): ContractRow {
	if (!field) return row;
	const { name, placeholder, focused } = field;
	const look = focused ? { ...row.look, focused } : row.look;
	return {
		...row,
		...(name ? { value: name } : {}),
		...(placeholder ? { placeholder } : {}),
		look
	};
}

/** One row with what the artboard shows of its element: a text's line, a control's edge and fill. */
function rowLook(
	row: ContractRow,
	looks: Looks,
	tree: ReturnType<typeof designTree>,
	gone: MovedElements
): ContractRow {
	const seen = looks.get(row.id);
	if (!seen) return row;
	const { struck, border, fill, size, lines, shape } = seen;
	const text = { struck, ...(size ? { size } : {}), ...(lines === 1 ? { lines } : {}) };
	const control = { border, ...(fill ? { fill } : {}), ...(shape ? { shape } : {}) };
	const paint = chipPaint(row.id, looks, tree, gone);
	const look = { ...(row.kind === 'text' ? text : control), ...(paint ? { paint } : {}) };
	return row.kind === 'text' ? { ...row, look } : fieldRow({ ...row, look }, seen.field);
}
/** The strong fills of a region, the largest first, one for each family of hues. */
function paints(region: DesignElement[], looks: Looks): PartPaint[] {
	const kept: PartPaint[] = [];
	for (const element of [...region].sort((one, other) => area(other) - area(one))) {
		const fill = looks.get(element.id)?.fill;
		if (typeof fill !== 'object' || area(element) < 16) continue;
		if (kept.some((paint) => hueGap(paint.hue, fill.hue) < hueFamily)) continue;
		const colour = looks.get(element.id)?.style?.background;
		kept.push({ id: element.id, hue: fill.hue, ...(colour ? { colour } : {}), box: element.rect });
	}
	return kept;
}

/** The texts a region strikes through that the part holds no row for. */
function struckTexts(region: DesignElement[], rows: ContractRow[], looks: Looks) {
	const held = new Set(rows.map((row) => row.id));
	return region
		.filter((element) => element.tag !== 'text' && !held.has(element.id))
		.filter((element) => looks.get(element.id)?.struck && /[\p{L}\p{N}]/u.test(element.text))
		.map((element) => ({ id: element.id, value: tidy(element.text) }));
}

/**
 * What a part is not judged on: the moved elements under its crop roots or behind its rows (for
 * the page, every moved element), and whether a root of its own crop is one of them.
 */
function lookGap(
	part: PartRows,
	roots: string[],
	tree: ReturnType<typeof designTree>,
	gone: MovedElements
): PartLookGap | undefined {
	const drawn = new Set([...roots.flatMap(tree.under), ...part.rows].map(({ id }) => id));
	const ids = [...gone.keys()].filter((id) => !roots.length || drawn.has(id));
	if (!ids.length) return undefined;
	const crop = roots.some((id) => gone.has(id));
	return { ids, ...(crop ? { crop } : {}), why: movedWords(gone.get(ids[0])!) };
}

/**
 * Pure: every part's rows with the look facts of the approved artboard. A row gets its element's
 * look. A part cropped at an element gets the strong colours its region paints and the boxes the
 * design draws, at or under its crop, around two or more of its rows. A part without a crop (the
 * page) takes the boxes from the whole artboard and paints nothing of its own: the artboard
 * also draws the app around it. Struck texts that are no row come from the part's region, or for
 * the page from the regions of the parts built into it. A frame shows only what it is passed.
 * A box around rows also gets what it paints, a band behind rows that only fills or rules them
 * is kept too, and a rooted part gets the characters it draws as text that are no word.
 * Each part and row also gets the style its design element draws: colours, border, corners, text.
 * An element the rows name as moved gives no fact, a part whose crop root moved keeps no fact of
 * its crop, and each part names what it is therefore not judged on.
 */
export function withLooks<Rows extends BuildRows>(
	rows: Rows,
	input: PartUsesInput,
	all: Looks
): Rows {
	const gone: MovedElements = new Map((rows.moved ?? []).map((element) => [element.id, element]));
	const looks: Looks = new Map([...all].filter(([id]) => !gone.has(id)));
	const tree = designTree(input.elements);
	const region = partRegions(input);
	const roots = new Map(input.visual.map((part) => [part.name, part.elementIds]));
	const plan = [...input.main, ...input.shared];
	const facts = (part: PartRows): PartLookFacts => {
		const rooted = Boolean(roots.get(part.part)?.length);
		const built = plan.filter((child) => child.usedBy.includes(part.part));
		const own = rooted ? region(part.part) : built.flatMap((child) => region(child.name));
		const ids = [...new Set(part.rows.map((row) => row.id))];
		const within = rooted ? (roots.get(part.part) ?? []).flatMap(tree.under) : input.elements;
		const boxes = { looks, tree, roots: roots.get(part.part) ?? [], rows: ids };
		const found = {
			icons: partIcons([...new Set(own)], {
				...{ looks, tree, roots: roots.get(part.part) ?? [] },
				rows: new Set(ids)
			}),
			struck: struckTexts([...new Set(own)], part.rows, looks),
			paints: rooted ? paints(own, looks) : [],
			surfaces: partSurfaces(within, boxes),
			bands: partBands(within, boxes),
			marks: rooted ? partMarks(within, boxes) : []
		};
		return Object.fromEntries(Object.entries(found).filter(([, list]) => list.length));
	};
	const parts = rows.parts.map((part) => {
		const crop = roots.get(part.part) ?? [];
		const gap = lookGap(part, crop, tree, gone);
		const looked = {
			...part,
			rows: part.rows.map((row) => rowLook(row, looks, tree, gone)),
			...(part.slots?.some((slot) => slot.frame) || gap?.crop ? {} : facts(part)),
			...(gap ? { unread: gap } : {})
		};
		return partStyles(looked, crop, { looks, tree, gone });
	});
	return { ...rows, parts };
}

/** Pure: the rows with what the artboard reading gave: looks and moved elements, or why none. */
export function withDesignLooks<Rows extends BuildRows>(
	rows: Rows,
	input: PartUsesInput,
	design: DesignLooks
): Rows {
	if ('reason' in design) return { ...rows, look: design.reason };
	const named = design.moved.length ? { ...rows, moved: design.moved } : rows;
	// The record of the reading goes with the rows: the tester passes no part of rows without it.
	const looked = {
		...withLooks(named, input, design.looks),
		...(design.read ? { read: design.read } : {})
	};
	// A layout part of another artboard is read from that artboard's own tree and looks.
	return withBoards(looked, input, withLooks);
}
