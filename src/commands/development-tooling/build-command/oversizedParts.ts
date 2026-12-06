// @harness-uid u_kw7hf3onif
import { elementBoxes } from './designCropCandidates';
import { cropInside } from './designCropFacts';
import { clearInstance, drawnAlike, likeSiblings, sameTree } from './repeatedInstance';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import type { ChildNeed, Oversize, PlannedPiece } from './oversizedParts.types';

const roleKinds: Record<string, string> = {
	button: 'button',
	switch: 'toggle',
	checkbox: 'toggle',
	radio: 'radio',
	tab: 'tab',
	textbox: 'input',
	searchbox: 'input',
	combobox: 'select',
	listbox: 'select',
	slider: 'slider',
	progressbar: 'meter',
	meter: 'meter'
};
const tagKinds: Record<string, string> = {
	button: 'button',
	input: 'input',
	textarea: 'input',
	select: 'select',
	progress: 'meter',
	meter: 'meter'
};
/** The kind of control an element is; a link is navigation text and counts as none. */
export const controlKind = (e: RenderedItem): string | undefined =>
	roleKinds[e.role] ?? tagKinds[e.tag];

/** What a part's picture holds: its picked elements and all drawn inside their boxes, never what they lie in. */
export function heldElements(elements: Elements, ids: string[]): Elements {
	if (!ids.length) return [];
	const parent = new Map(elements.map((e) => [e.id, e.parent]));
	const above = new Set<string>();
	for (const id of ids)
		for (let up = parent.get(id); up && up !== '-'; up = parent.get(up)) above.add(up);
	const boxes = elementBoxes(elements, ids);
	return elements.filter(
		(e) => ids.includes(e.id) || (!above.has(e.id) && boxes.some((b) => cropInside(e.rect, b)))
	);
}
/** The held elements an element lies in, nearest first. */
function ancestors(held: Map<string, RenderedItem>, e: RenderedItem) {
	const up: RenderedItem[] = [];
	for (let at = held.get(e.parent); at; at = held.get(at.parent)) up.push(at);
	return up;
}
const inOpaque = (e: RenderedItem, up: RenderedItem[]) =>
	Boolean(e.opaque) || up.some((a) => Boolean(a.opaque));
const skipGroupCandidate = (e: RenderedItem, up: RenderedItem[], taken: Set<string>) =>
	taken.has(e.id) ||
	up.some((a) => taken.has(a.id)) ||
	Boolean(controlKind(e)) ||
	!up.some((a) => a.painted) ||
	inOpaque(e, up);
/** Groups of like composite elements the part holds together with a painted frame around them. */
function framedGroups(elements: Elements, held: Elements) {
	const byId = new Map(held.map((e) => [e.id, e]));
	const taken = new Set<string>();
	const groups: string[][] = [];
	for (const e of held) {
		const up = ancestors(byId, e);
		if (skipGroupCandidate(e, up, taken)) continue;
		if (held.filter((inner) => ancestors(byId, inner).includes(e)).length < 2) continue;
		const like = likeSiblings(elements, e.id).filter((other) => byId.has(other.id));
		if (!like.length) continue;
		const ids = [e, ...like].map((one) => one.id);
		for (const id of ids) taken.add(id);
		// Rows drawn alike under several frames are one child, however many frames repeat them.
		const same = groups.find((group) => drawnAlike(elements, group[0], e.id));
		if (same) same.push(...ids);
		else groups.push(ids);
	}
	return { groups, taken };
}
/** The controls a part holds outside its repeated groups, by kind; what lies inside a control is the control. */
function looseControls(held: Elements, grouped: Set<string>) {
	const byId = new Map(held.map((e) => [e.id, e]));
	const kinds = new Map<string, string[]>();
	for (const e of held) {
		const kind = controlKind(e);
		const up = ancestors(byId, e);
		if (!kind || grouped.has(e.id) || inOpaque(e, up) || up.some((a) => grouped.has(a.id) || Boolean(controlKind(a)))) continue;
		kinds.set(kind, [...(kinds.get(kind) ?? []), e.id]);
	}
	return kinds;
}
function groupKind(elements: Elements, group: string[]): 'card' | 'row' {
	const items = group
		.map((id) => elements.find((e) => e.id === id))
		.filter((e): e is RenderedItem => Boolean(e));
	if (!items.length) return 'row';
	const { width, height } = items[0].rect;
	const boxy = height >= 64 && width / Math.max(height, 1) <= 2.2;
	const sideBySide =
		items.length >= 2 &&
		Math.abs(items[1].rect.x - items[0].rect.x) > Math.abs(items[1].rect.y - items[0].rect.y);
	return boxy || sideBySide ? 'card' : 'row';
}
/**
 * Whether one build is too much for a part (rule Spent 6, as far as a plan can tell): it holds a
 * repeated group together with its frame, or more than one kind of control.
 */
export function oversizedPart(elements: Elements, ids: string[]): Oversize | undefined {
	const held = heldElements(elements, ids);
	const { groups, taken } = framedGroups(elements, held);
	const kinds = looseControls(held, taken);
	const mixed = kinds.size > 1 ? [...kinds] : [];
	const rows = groups.map((group) => ({
		kind: groupKind(elements, group),
		instances: preferClear(elements, group)
	}));
	const needs: ChildNeed[] = [...mixed.map(([kind, instances]) => ({ kind, instances })), ...rows];
	if (!needs.length) return undefined;
	const reasons = [
		rows.length ? 'a repeated group together with its frame' : '',
		mixed.length ? 'more than one kind of control: ' + mixed.map(([kind]) => kind).join(', ') : ''
	];
	return { reason: 'holds ' + reasons.filter(Boolean).join(', and '), needs };
}
function preferClear(elements: Elements, group: string[]) {
	const clear = clearInstance(elements, group[0]);
	return [clear, ...group.filter((id) => id !== clear)];
}
/** The planned part that already pictures a needed child: drawn alike, or a control of the same tree at another size. */
export function plannedAlike(elements: Elements, need: ChildNeed, planned: PlannedPiece[]) {
	return planned.find((part) => {
		if (part.ids.length !== 1) return false;
		const el = elements.find((e) => e.id === part.ids[0]);
		const isGroupItem = need.kind === 'row' || need.kind === 'card';
		const control = !isGroupItem && Boolean(el && controlKind(el));
		return need.instances.some((id) =>
			control ? sameTree(elements, id, part.ids[0]) : drawnAlike(elements, id, part.ids[0])
		);
	});
}
/** Whether a part planned inside this one already holds the child it needs, so it composes it today. */
export function coveredInside(
	elements: Elements,
	need: ChildNeed,
	parent: PlannedPiece,
	planned: PlannedPiece[]
) {
	const size = heldElements(elements, parent.ids).length;
	const own = new Set(heldElements(elements, parent.ids).map((e) => e.id));
	return planned.some((part) => {
		const held = heldElements(elements, part.ids);
		const inside = part.ids.every((id) => own.has(id)) && held.length < size;
		if (need.kind === 'row' || need.kind === 'card')
			return inside && held.some((e) => need.instances.includes(e.id));
		return (
			(inside || part.usedBy.includes(parent.name)) &&
			held.some((e) => controlKind(e) === need.kind)
		);
	});
}
