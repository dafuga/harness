// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind, heldElements } from './oversizedParts';
import { likeSiblings, sameSize, treeReader } from './repeatedInstance';

const wrapperName = /\b(card|frame|panel|box|shell|surface|container|wrapper)\b/i;
const isWrapperName = (name: string) => wrapperName.test(name.replace(/([a-z])([A-Z])/g, '$1 $2'));
export const wrapsSharedPart = (a: { name?: string; usedBy?: string[] }, b: { name?: string }) =>
	Boolean(a.name && b.name && isWrapperName(a.name) && a.usedBy?.includes(b.name));

export const sharedIdsKey = (ids: string[]) =>
	ids.length ? [...new Set(ids)].sort().join(',') : undefined;

export function sharedLibraryKey(part: {
	decision?: string;
	library?: string;
	designMatch?: string | null;
}) {
	if (part.decision === 'new') return undefined;
	const name = (part.library ?? part.designMatch ?? '').trim();
	return name ? name.toLowerCase() : undefined;
}

export function sharedLeafKey(elements: Elements, ids: string[]): string | undefined {
	const held = heldElements(elements, ids);
	if (!held.length) return undefined;
	const parents = new Set(held.map((e) => e.parent));
	return sharedIdsKey(held.filter((e) => !parents.has(e.id)).map((e) => e.id));
}

export function isSingleItemContainerIds(
	elements: Elements,
	idsA: string[],
	idsB: string[]
): boolean {
	if (idsA.length !== 1 || idsB.length !== 1 || idsA[0] === idsB[0]) return false;
	const heldA = new Set(heldElements(elements, idsA).map((e) => e.id));
	const heldB = new Set(heldElements(elements, idsB).map((e) => e.id));
	return (
		(heldA.has(idsB[0]) && likeSiblings(elements, idsB[0]).length === 0) ||
		(heldB.has(idsA[0]) && likeSiblings(elements, idsA[0]).length === 0)
	);
}

function childrenByParent(elements: Elements): Map<string, string[]> {
	const map = new Map<string, string[]>();
	for (const el of elements) {
		if (el.parent === '-') continue;
		const list = map.get(el.parent) ?? [];
		list.push(el.id);
		map.set(el.parent, list);
	}
	return map;
}

function enclosingRow(
	ids: string[],
	byId: Map<string, RenderedItem>,
	kids: Map<string, string[]>
): RenderedItem | undefined {
	if (ids.length === 1) return byId.get(ids[0]);
	const items = ids.map((id) => byId.get(id)).filter((e): e is RenderedItem => Boolean(e));
	if (items.length < 2 || items.length !== ids.length) return undefined;
	const parentId = items[0].parent;
	if (parentId === '-' || items.some((e) => e.parent !== parentId)) return undefined;
	const idSet = new Set(ids);
	const siblings = kids.get(parentId) ?? [];
	return siblings.length && siblings.every((id) => idSet.has(id)) ? byId.get(parentId) : undefined;
}

/** Pure: builds a lookup key for composite non-control sibling rows under the same parent. */
export function siblingRowReader(elements: Elements) {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const kids = childrenByParent(elements);
	const tree = treeReader(elements);
	const elementOf = (ids: string[]) => enclosingRow(ids, byId, kids);
	return {
		elementOf,
		groupKey(ids: string[]): string | undefined {
			const el = elementOf(ids);
			if (!el || el.parent === '-' || controlKind(el) || !kids.has(el.id)) return undefined;
			return `${el.parent}:${tree(el)}`;
		}
	};
}

function sameLeavesFault(
	plan: CheckInput,
	vis: Map<string, string[]>,
	elements: Elements
): string | undefined {
	const seen = new Map<string, { part: CheckInput['shared'][number]; ids: string[] }[]>();
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const key = sharedLeafKey(elements, ids);
		if (!key) continue;
		const group = seen.get(key) ?? [];
		const prev = group.find((g) => !isSingleItemContainerIds(elements, g.ids, ids));
		if (prev) {
			return `Duplicate shared components ("${prev.part.name ?? prev.part.image}" and "${part.name ?? part.image}") cover the same leaf elements (${key}): merge them into one shared entry.`;
		}
		group.push({ part, ids });
		seen.set(key, group);
	}
	return undefined;
}

function sameIdsFault(plan: CheckInput, vis: Map<string, string[]>): string | undefined {
	const seen = new Map<string, CheckInput['shared'][number]>();
	for (const part of plan.shared) {
		const key = sharedIdsKey(vis.get(part.image) ?? []);
		if (!key) continue;
		const prev = seen.get(key);
		if (prev) {
			return `Duplicate shared components ("${prev.name ?? prev.image}" and "${part.name ?? part.image}") crop the same elements (${key}): merge them into one shared entry.`;
		}
		seen.set(key, part);
	}
	return undefined;
}

function siblingRowSplitFault(
	plan: CheckInput,
	vis: Map<string, string[]>,
	elements: Elements
): string | undefined {
	const reader = siblingRowReader(elements);
	const seen = new Map<string, { part: CheckInput['shared'][number]; el: RenderedItem }[]>();
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const key = reader.groupKey(ids);
		const el = reader.elementOf(ids);
		if (!key || !el) continue;
		const group = seen.get(key) ?? [];
		const prev = group.find((g) => sameSize(g.el, el));
		if (prev) {
			return `Duplicate shared components ("${prev.part.name ?? prev.part.image}" and "${part.name ?? part.image}") split sibling rows under the same parent (${el.parent}): merge them into one shared entry.`;
		}
		group.push({ part, el });
		seen.set(key, group);
	}
	return undefined;
}

function sameLibraryFault(plan: CheckInput): string | undefined {
	const seen = new Map<string, string>();
	for (const part of plan.shared) {
		const key = part.decision === 'reuse' ? sharedLibraryKey(part) : undefined;
		if (!key) continue;
		const prev = seen.get(key);
		if (prev) {
			const lib = (part.designMatch ?? '').trim();
			return `Duplicate shared components ("${prev}" and "${part.name ?? part.image}") both reuse "${lib}": merge them into one shared entry.`;
		}
		seen.set(key, part.name ?? part.image);
	}
	return undefined;
}

/** Pure: collapses shared wrapper frames (e.g. CardFrame) that crop the same element as a new shared card they wrap. */
export function collapseSharedFramesIntoCards<
	T extends { part: { name: string; description: string; decision: string; library: string; usedBy: string[] }; ids: string[]; box?: string }
>(elements: Elements, ranked: T[], dropped: Set<string>) {
	const sameCrop = (a: T, b: T) => {
		const [idA, leafA] = [sharedIdsKey(a.ids), sharedLeafKey(elements, a.ids)];
		return (
			Boolean(idA && idA === sharedIdsKey(b.ids)) ||
			Boolean(leafA && leafA === sharedLeafKey(elements, b.ids)) ||
			Boolean(a.box && a.box === b.box)
		);
	};
	for (const frame of ranked) {
		if (dropped.has(frame.part.name)) continue;
		const cards = ranked.filter(
			(c) =>
				c !== frame && !dropped.has(c.part.name) && c.part.decision === 'new' &&
				wrapsSharedPart(frame.part, c.part) && sameCrop(frame, c)
		);
		const ref = frame.part.library.trim() || frame.part.name;
		for (const card of cards) {
			if (ref && !card.part.description.toLowerCase().includes(ref.toLowerCase())) {
				const d = card.part.description.trim();
				card.part.description = `${d}${d.endsWith('.') ? ' ' : '. '}Composes ${ref}.`;
			}
			frame.part.usedBy = frame.part.usedBy.filter((u) => u !== card.part.name);
		}
		if (cards.length && !frame.part.usedBy.length) dropped.add(frame.part.name);
	}
}

/** Pure: self-check fault when two shared entries reuse the same library component, crop the same elements, or split sibling rows. */
export function duplicateSharedReuseFault(
	plan: CheckInput,
	vis?: Map<string, string[]>,
	elements?: Elements
): string | undefined {
	const libFault = sameLibraryFault(plan);
	if (libFault || !vis) return libFault;
	return (
		sameIdsFault(plan, vis) ??
		(elements
			? (sameLeavesFault(plan, vis, elements) ?? siblingRowSplitFault(plan, vis, elements))
			: undefined)
	);
}
