// @harness-uid u_kw7hf3onif
import type {
	BuildRows,
	ContractRow,
	DesignBox,
	DesignElement,
	PartRows,
	PartRowsInput
} from './buildPartRows.types';
import { partSlots, slotFields } from './buildPartSlots';

const tagRoles: Record<string, string> = {
	a: 'link',
	button: 'button',
	input: 'textbox',
	select: 'combobox',
	textarea: 'textbox'
};
const controls = new Set([
	...['button', 'checkbox', 'combobox', 'link', 'menuitem', 'radio', 'searchbox'],
	...['slider', 'spinbutton', 'switch', 'tab', 'textbox']
]);
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The rows one design element asks for: its own text, and itself as a control when it has a name. */
function elementRows(element: DesignElement): ContractRow[] {
	// A `text` pseudo-element repeats its parent's own text; a glyph alone ("×") is an icon.
	const own = element.tag === 'text' ? '' : tidy(element.text);
	const text = /[\p{L}\p{N}]/u.test(own) ? own : '';
	const role = element.role || tagRoles[element.tag] || '';
	const name = tidy(element.label) || own;
	const row = { id: element.id, box: element.rect };
	return [
		...(text ? [{ ...row, kind: 'text' as const, value: text }] : []),
		...(controls.has(role) && name ? [{ ...row, kind: 'control' as const, role, value: name }] : [])
	];
}

/** Element ids a data row cites in its "used by" text: `e49`, and every id of `e52–e55`. */
function citedIds(usedBy: string[]) {
	const ids = new Set<string>();
	for (const match of usedBy.join(' ').matchAll(/\be(\d+)(?:\s*[–-]\s*e(\d+))?/g)) {
		const first = Number(match[1]);
		const last = Math.max(first, Number(match[2] ?? first));
		for (let id = first; id <= Math.min(last, first + 500); id++) ids.add(`e${id}`);
	}
	return ids;
}

/**
 * Pure: every part's contract rows, read from the plan alone. A part's rows are the visible texts
 * and named controls of the design tree under its crop's root element(s). A part without a root
 * (the page) holds the rows of the parts that name it in "used by". A data row is attached to the
 * rows it cites by element id; one that cites no part's element stays a page row. A part the
 * design draws between another part's crop pieces becomes that part's slot.
 */
export function buildPartRows(input: PartRowsInput): BuildRows {
	const tree = designTree(input.elements);
	const cited = input.data.map((row) => ({ row, ids: citedIds(row.usedBy) }));
	const held = new Set<string>();
	const rooted = new Map<string, ContractRow[]>();
	for (const part of input.visual.filter((row) => row.elementIds.length)) {
		const elements = [...new Set(part.elementIds.flatMap(tree.under))];
		for (const element of elements) held.add(element.id);
		const rows = elements.flatMap(elementRows).map((row) => {
			const data = cited.filter(({ ids }) => tree.inside(ids, row.id)).map(({ row }) => row.name);
			return data.length ? { ...row, data } : row;
		});
		rooted.set(part.name, rows);
	}
	const plan = [...input.main, ...input.shared];
	const roots = new Map(input.visual.map((part) => [part.name, part.elementIds]));
	const box = (name: string) =>
		union((roots.get(name) ?? []).flatMap((id) => tree.byId.get(id)?.rect ?? []));
	const boxes = new Map(plan.map((part) => [part.name, box(part.name)]));
	const places = partSlots(input);
	const parts: PartRows[] = plan.map((part) => ({
		part: part.name,
		box: boxes.get(part.name),
		rows: frame(roots, part) ? [] : (rooted.get(part.name) ?? composed(plan, rooted, part.name)),
		...slotFields(places, boxes, part.name)
	}));
	const page = cited.filter(({ ids }) => ![...ids].some((id) => held.has(id)));
	return { parts, page: page.map(({ row }) => row) };
}

/**
 * A part several parts compose, cropped at the whole of one of them, is their frame: what that crop
 * shows is the composing part's content, so the frame itself is asked for no row.
 */
function frame(roots: Map<string, string[]>, part: PartRowsInput['main'][number]) {
	const at = (name: string) => [...(roots.get(name) ?? [])].sort().join(' ');
	const users = part.usedBy.map(at);
	return at(part.name) !== '' && users.includes(at(part.name)) && new Set(users).size > 1;
}

/** The design tree by id: everything under an element, and whether an element sits inside a set. */
function designTree(elements: DesignElement[]) {
	const byId = new Map(elements.map((element) => [element.id, element]));
	const children = new Map<string, DesignElement[]>();
	for (const element of elements)
		children.set(element.parent, [...(children.get(element.parent) ?? []), element]);
	const under = (id: string): DesignElement[] => {
		const root = byId.get(id);
		return root ? [root, ...(children.get(id) ?? []).flatMap((child) => under(child.id))] : [];
	};
	const inside = (ids: Set<string>, id: string): boolean =>
		ids.has(id) || (byId.has(id) && inside(ids, byId.get(id)!.parent));
	return { byId, under, inside };
}

/** The box around a part's root element(s) on the desktop artboard. */
function union(boxes: DesignBox[]): DesignBox | undefined {
	if (!boxes.length) return undefined;
	const x = Math.min(...boxes.map((box) => box.x));
	const y = Math.min(...boxes.map((box) => box.y));
	const right = Math.max(...boxes.map((box) => box.x + box.width));
	const bottom = Math.max(...boxes.map((box) => box.y + box.height));
	return { x, y, width: right - x, height: bottom - y };
}

/** A part with no root of its own shows what the parts built into it show, each row once. */
function composed(
	plan: PartRowsInput['main'],
	rooted: Map<string, ContractRow[]>,
	name: string
): ContractRow[] {
	const seen = new Set<string>();
	return plan
		.filter((part) => part.usedBy.includes(name))
		.flatMap((part) => rooted.get(part.name) ?? [])
		.filter((row) => !seen.has(row.kind + row.id) && seen.add(row.kind + row.id));
}
