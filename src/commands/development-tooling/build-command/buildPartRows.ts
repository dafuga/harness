// @harness-uid u_kw7hf3onif
import type {
	BuildRows,
	ContractRow,
	DesignBox,
	DesignElement,
	PartRows,
	PartRowsInput
} from './buildPartRows.types';
import { designTree, elementRole } from './buildDesignTree';
import { shellRows } from './buildLayoutRows';
import { onBoard } from './buildLayoutSlot';
import { frameFields, partFrames, partSlots, slotFields } from './buildPartSlots';
import { readTexts, type ReadText } from './buildRowText';

const controls = new Set([
	...['button', 'checkbox', 'combobox', 'link', 'menuitem', 'radio', 'searchbox'],
	...['slider', 'spinbutton', 'switch', 'tab', 'textbox']
]);
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The placeholder a field of the design tree holds, kept apart from its name. */
function heldBy({ placeholder }: DesignElement): { placeholder?: string } {
	const held = tidy(placeholder ?? '');
	return held ? { placeholder: held } : {};
}

/**
 * The rows one design element asks for: the text a person reads at it, and itself as a control
 * when it has a name. Its text is its own; with elements drawn in its lines (`read`), theirs too.
 */
function subtreeText(tree: ReturnType<typeof designTree>, element: DesignElement): string {
	if (elementRole(element) !== 'button' || tidy(element.label) || tidy(element.text)) return '';
	return tree
		.under(element.id)
		.filter((child) => child.tag !== 'text')
		.map((child) => tidy(child.text))
		.filter(Boolean)
		.join(' ');
}

function rowText(element: DesignElement, read?: ReadText): string {
	const own = element.tag === 'text' ? '' : tidy(element.text);
	if (!/[\p{L}\p{N}]/u.test(own)) return '';
	return read?.value ?? own;
}

function controlRow(
	element: DesignElement,
	row: { id: string; box: DesignBox },
	labelText: string
): ContractRow[] {
	const role = elementRole(element);
	const own = element.tag === 'text' ? '' : tidy(element.text);
	const name = tidy(element.label) || own || labelText;
	if (!controls.has(role) || !name) return [];
	return [{ ...row, kind: 'control', role, value: name, ...heldBy(element) }];
}

function elementRows(
	element: DesignElement,
	read?: ReadText,
	labelText = ''
): ContractRow[] {
	// A `text` pseudo-element repeats its parent's own text; a glyph alone ("×") is an icon.
	const text = rowText(element, read);
	const row = { id: element.id, box: element.rect };
	const textRows: ContractRow[] = text
		? [{ ...row, kind: 'text', value: text, ...(read ? { runs: read.runs } : {}) }]
		: [];
	return [...textRows, ...controlRow(element, row, labelText)];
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
 * design draws at or between another part's crop pieces becomes that part's slot. A frame is asked for
 * no row: its crop shows the content of a part built on it, which it takes as `children`. A
 * shared layout part with a content slot is asked for no row the design draws in that slot.
 */
export function buildPartRows(input: PartRowsInput): BuildRows {
	const tree = designTree(input.elements);
	const reads = readTexts(input.elements);
	const plan = [...input.main, ...input.shared];
	// A layout part of another artboard is not in this tree: its row gives its box, and no row.
	const off = new Map(plan.filter(onBoard).map((part) => [part.name, part.rect]));
	const visual = input.visual.filter((part) => !off.has(part.name));
	const cited = input.data.map((row) => ({ row, ids: citedIds(row.usedBy) }));
	const held = new Set<string>();
	const rooted = new Map<string, ContractRow[]>();
	for (const part of visual.filter((row) => row.elementIds.length)) {
		const elements = [...new Set(part.elementIds.flatMap(tree.under))];
		for (const element of elements) held.add(element.id);
		const read = elements.flatMap((element) =>
			elementRows(element, reads.get(element.id), subtreeText(tree, element))
		);
		const rows = read.map((row) => {
			const data = cited.filter(({ ids }) => tree.inside(ids, row.id)).map(({ row }) => row.name);
			return data.length ? { ...row, data } : row;
		});
		rooted.set(part.name, rows);
	}
	const roots = new Map(visual.map((part) => [part.name, part.elementIds]));
	const box = (name: string) =>
		union((roots.get(name) ?? []).flatMap((id) => tree.byId.get(id)?.rect ?? []));
	const boxes = new Map(plan.map((part) => [part.name, off.get(part.name) ?? box(part.name)]));
	const places = partSlots({ ...input, visual });
	const frames = partFrames({ ...input, visual });
	const fields = (name: string) =>
		frameFields(frames, boxes, name, slotFields(places, boxes, name));
	const parts = plan.map((part) => {
		const own = rooted.get(part.name) ?? composed(plan, rooted, part.name);
		// What another part draws in a slot of this one is that part's, also at a crop piece.
		const slotted = places.filter((place) => place.host === part.name);
		const left = new Set(slotted.flatMap((place) => roots.get(place.part) ?? []));
		const rows = frames.has(part.name) ? [] : own.filter((row) => !tree.inside(left, row.id));
		const read: PartRows = {
			part: part.name,
			box: boxes.get(part.name),
			rows,
			...fields(part.name)
		};
		// A layout part with a slot keeps the rows of its own region; its users are told of it.
		return shellRows(read, part, plan);
	});
	const page = cited.filter(({ ids }) => ![...ids].some((id) => held.has(id)));
	return { parts, page: page.map(({ row }) => row) };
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
