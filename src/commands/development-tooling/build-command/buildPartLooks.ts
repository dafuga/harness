// @harness-uid u_kw7hf3onif
import { designTree } from './buildDesignTree';
import type {
	BuildRows,
	ContractRow,
	DesignElement,
	PartLookFacts,
	PartPaint,
	PartRows
} from './buildPartRows.types';
import { partRegions } from './buildPartSlots';
import type { PartUsesInput } from './buildPartUses.types';
import type { ElementLooks as Looks } from './designLook.types';
import { hueFamily, hueGap } from './part-tester/lookHue';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const area = (element: DesignElement) => element.rect.width * element.rect.height;

/** One row with what the artboard shows of its element: a text's line, a control's edge and fill. */
function rowLook(row: ContractRow, looks: Looks): ContractRow {
	const seen = looks.get(row.id);
	if (!seen) return row;
	const { struck, border, fill, size, lines, shape } = seen;
	const text = { struck, ...(size ? { size } : {}), ...(lines === 1 ? { lines } : {}) };
	const control = { border, ...(fill ? { fill } : {}), ...(shape ? { shape } : {}) };
	return { ...row, look: row.kind === 'text' ? text : control };
}

/** The strong fills of a region, the largest first, one for each family of hues. */
function paints(region: DesignElement[], looks: Looks): PartPaint[] {
	const kept: PartPaint[] = [];
	for (const element of [...region].sort((one, other) => area(other) - area(one))) {
		const fill = looks.get(element.id)?.fill;
		if (typeof fill !== 'object' || area(element) < 16) continue;
		if (kept.some((paint) => hueGap(paint.hue, fill.hue) < hueFamily)) continue;
		kept.push({ id: element.id, hue: fill.hue, box: element.rect });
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
 * Pure: every part's rows with the look facts of the approved artboard. A row gets its element's
 * look. A part cropped at an element gets the strong colours its region paints and the boxes the
 * design draws, at or under its crop, around two or more of its rows. A part without a crop (the
 * page) takes the boxes from the whole artboard and paints nothing of its own: the artboard
 * also draws the app around it. Struck texts that are no row come from the part's region, or for
 * the page from the regions of the parts built into it. A frame shows only what it is passed.
 */
export function withLooks<Rows extends BuildRows>(
	rows: Rows,
	input: PartUsesInput,
	looks: Looks
): Rows {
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
		const surfaces = within
			.filter((element) => looks.get(element.id)?.surface)
			.map(({ id, rect }) => ({
				...{ id, box: rect },
				rows: ids.filter((row) => tree.inside(new Set([id]), row))
			}))
			.filter((surface) => surface.rows.length > 1);
		const found = {
			struck: struckTexts([...new Set(own)], part.rows, looks),
			paints: rooted ? paints(own, looks) : [],
			surfaces
		};
		return Object.fromEntries(Object.entries(found).filter(([, list]) => list.length));
	};
	const parts = rows.parts.map((part) => ({
		...part,
		rows: part.rows.map((row) => rowLook(row, looks)),
		...(part.slots?.some((slot) => slot.frame) ? {} : facts(part))
	}));
	return { ...rows, parts };
}
