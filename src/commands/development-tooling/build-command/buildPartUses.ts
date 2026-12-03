// @harness-uid u_kw7hf3onif
import type { BuildRows, DesignElement } from './buildPartRows.types';
import { partSlots } from './buildPartSlots';
import type { JudgedBuildRows, PartUsesInput, UnshownUse } from './buildPartUses.types';

const tagRoles: Record<string, string> = {
	a: 'link',
	button: 'button',
	input: 'textbox',
	select: 'combobox',
	textarea: 'textbox'
};
/** The control an element is to a person: its role, or the one its tag gives it; '' for none. */
const control = (element: DesignElement) => element.role || tagRoles[element.tag] || '';

/** The design tree by parent: everything under an element, and the siblings between crop pieces. */
function designTree(elements: DesignElement[]) {
	const byId = new Map(elements.map((element) => [element.id, element]));
	const children = new Map<string, DesignElement[]>();
	for (const element of elements)
		children.set(element.parent, [...(children.get(element.parent) ?? []), element]);
	const under = (id: string): DesignElement[] => {
		const root = byId.get(id);
		return root ? [root, ...(children.get(id) ?? []).flatMap((child) => under(child.id))] : [];
	};
	const between = (pieces: string[]) => {
		const parents = new Set(pieces.map((id) => byId.get(id)?.parent));
		const [parent] = parents;
		if (pieces.length < 2 || parents.size !== 1 || parent === undefined) return [];
		const siblings = children.get(parent) ?? [];
		const at = pieces.map((id) => siblings.findIndex((element) => element.id === id));
		return siblings.slice(Math.min(...at) + 1, Math.max(...at)).map((element) => element.id);
	};
	return { byId, under, between };
}

/** Every part that composes the named one, directly or through the parts between them. */
function composers(usedBy: Map<string, string[]>, name: string, seen = new Set<string>()) {
	for (const user of usedBy.get(name) ?? [])
		if (!seen.has(user)) composers(usedBy, user, seen.add(user));
	return seen;
}

/**
 * Pure: the "used by" entries of the plan that the design tree does not bear out. Only a part
 * cropped at a control is checked: a design draws a control as that control wherever it is used,
 * while a heading or frame may be other tags elsewhere. It is shown in a user when one of its crop
 * roots, or an element of a root's control role, lies in the region of the user or of a part that
 * composes the user. A region is the design tree under a part's crop pieces and what the design
 * draws between them, less the parts it only leaves a slot for. A user cropped at no element (the
 * page) is never disproved.
 */
export function unshownUses(input: PartUsesInput): UnshownUse[] {
	const plan = [...input.main, ...input.shared];
	const tree = designTree(input.elements);
	const roots = new Map(input.visual.map((part) => [part.name, part.elementIds]));
	const usedBy = new Map(plan.map((part) => [part.name, part.usedBy]));
	const slots = partSlots(input);
	const region = (name: string) => {
		const pieces = roots.get(name) ?? [];
		const open = slots.filter((slot) => slot.host === name).map((slot) => slot.part);
		const left = new Set(open.flatMap((part) => roots.get(part) ?? []).flatMap(tree.under));
		const held = [...pieces, ...tree.between(pieces)].flatMap(tree.under);
		return held.filter((element) => !left.has(element));
	};
	return plan.flatMap((part) => {
		const own = (roots.get(part.name) ?? []).flatMap((id) => tree.byId.get(id) ?? []);
		const like = new Set(own.map(control).filter(Boolean));
		const shown = (element: DesignElement) => own.includes(element) || like.has(control(element));
		return part.usedBy
			.filter((user) => like.size && roots.get(user)?.length)
			.filter((user) => ![user, ...composers(usedBy, user)].flatMap(region).some(shown))
			.map((user) => ({ part: part.name, user }));
	});
}

/** Pure: the fixed rows with, on each part, the planned children the design does not draw in it. */
export function withUnshownUses(fixed: BuildRows, input: PartUsesInput): JudgedBuildRows {
	const unshown = unshownUses(input);
	const parts = fixed.parts.map((rows) => {
		const names = unshown.filter((use) => use.user === rows.part).map((use) => use.part);
		return names.length ? { ...rows, unshown: names } : rows;
	});
	return { ...fixed, parts };
}

/** Pure: the planned children a part is asked for: those the design draws in it. */
export const requiredUses = (uses: string[], unshown: string[] = []) =>
	uses.filter((name) => !unshown.includes(name));

/** One line a person reads on the part's task: which planned children are not asked of it. */
export const unshownNote = (unshown: string[] = []) =>
	unshown.length
		? `the plan's "used by" names this part for ${unshown.join(', ')}, but the design draws none here: not required`
		: '';
