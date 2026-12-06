// @harness-uid u_kw7hf3onif
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { heldElements } from './oversizedParts';
import { drawnAlike, treeReader } from './repeatedInstance';
import type { HeldPart, SharedSingle } from './repeatedInstanceUnion.types';
import type { PlanSections, Review } from './splitPlanParts.types';

function singleSharedParts(
	byId: Map<string, RenderedItem>,
	tree: (el: RenderedItem) => string,
	stages: PlanSections,
	visual: Map<string, string[]>
): SharedSingle[] {
	const result: SharedSingle[] = [];
	for (const part of stages.shared.components) {
		const ids = visual.get(part.name) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		if (el) result.push({ name: part.name, el, shape: tree(el) });
	}
	return result;
}

function matchingShared(
	ids: string[],
	byId: Map<string, RenderedItem>,
	tree: (el: RenderedItem) => string,
	singles: SharedSingle[]
): SharedSingle | undefined {
	if (ids.length < 2) return undefined;
	const items = ids.map((id) => byId.get(id)).filter((e): e is RenderedItem => Boolean(e));
	if (items.length !== ids.length) return undefined;
	const shape = tree(items[0]);
	if (items.some((item) => tree(item) !== shape)) return undefined;
	return singles.find((single) => single.shape === shape);
}

function containingPartFor(
	elements: Elements,
	id: string,
	exclude: Set<string>,
	ctx: { byId: Map<string, RenderedItem>; heldParts: HeldPart[]; singles: SharedSingle[] }
): string | undefined {
	const ownSize = heldElements(elements, [id]).length;
	const direct = ctx.heldParts.find(
		(part) => !exclude.has(part.name) && part.held.has(id) && part.held.size > ownSize
	);
	if (direct) return direct.name;
	const item = ctx.byId.get(id);
	for (let up = item ? ctx.byId.get(item.parent) : undefined; up; up = ctx.byId.get(up.parent)) {
		const like = ctx.singles.find(
			(part) => !exclude.has(part.name) && drawnAlike(elements, up.id, part.el.id)
		);
		if (like) return like.name;
	}
	return undefined;
}

function pruneUsedBy(
	stages: PlanSections,
	dropped: Map<string, string[]>,
	pageName: string
): void {
	for (const part of stages.shared.components) {
		const fallback = part.usedBy.flatMap((u) => dropped.get(u) ?? []);
		const kept = part.usedBy.filter((u) => !dropped.has(u));
		part.usedBy = kept.length ? kept : [...new Set(fallback.length ? fallback : [pageName])];
		for (const variant of [...(part.sizeVariants ?? []), ...(part.styleVariants ?? [])]) {
			const keptVariant = variant.usedBy.filter((u) => !dropped.has(u));
			variant.usedBy = keptVariant.length ? keptVariant : [pageName];
		}
	}
}

/**
 * Pure: drops any candidate page section whose picked elements are all repeated instances of a
 * shared part sitting inside other planned parts, removes the dropped section from shared parts'
 * usedBy lists, and returns the picture file names to remove from disk.
 */
export function dropRepeatedInstanceUnions(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	pageName: string
): string[] {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const tree = treeReader(elements);
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const singles = singleSharedParts(byId, tree, stages, visual);
	if (!singles.length) return [];
	const heldParts: HeldPart[] = [...stages.shared.components, ...stages.main.sections]
		.map((part) => ({
			name: part.name,
			held: new Set(heldElements(elements, visual.get(part.name) ?? []).map((e) => e.id))
		}))
		.sort((a, b) => a.held.size - b.held.size);
	const dropped = new Map<string, string[]>();
	for (const section of stages.main.sections) {
		const ids = visual.get(section.name) ?? [];
		const shared = matchingShared(ids, byId, tree, singles);
		if (!shared) continue;
		const exclude = new Set([section.name, shared.name, ...dropped.keys()]);
		const containers = ids.map((id) =>
			containingPartFor(elements, id, exclude, { byId, heldParts, singles })
		);
		if (containers.every((owner): owner is string => Boolean(owner)))
			dropped.set(section.name, [...new Set(containers)]);
	}
	if (!dropped.size) return [];
	const files = review.pictures.filter((p) => dropped.has(p.name)).map((p) => p.file);
	stages.main.sections = stages.main.sections.filter((s) => !dropped.has(s.name));
	review.pictures = review.pictures.filter((p) => !dropped.has(p.name));
	review.visual = review.visual.filter((v) => !dropped.has(v.name));
	pruneUsedBy(stages, dropped, pageName);
	return files;
}

function unwrapSingleChild(kids: Map<string, RenderedItem[]>, el: RenderedItem): RenderedItem {
	let cur = el;
	while (!cur.painted) {
		const next = kids.get(cur.id) ?? [];
		if (next.length !== 1) break;
		cur = next[0];
	}
	return cur;
}

function findRedundantWrapper(
	stages: PlanSections,
	singles: Map<string, SharedSingle>,
	kids: Map<string, RenderedItem[]>,
	tree: (el: RenderedItem) => string
): { name: string; parent: string } | undefined {
	const sharedNames = new Set(stages.shared.components.map((c) => c.name));
	for (const part of stages.shared.components) {
		if (part.usedBy.length !== 1 || !sharedNames.has(part.usedBy[0])) continue;
		const own = singles.get(part.name);
		if (!own || own.el.painted) continue;
		const children = kids.get(own.el.id) ?? [];
		if (!children.length) continue;
		const childShapes = children.map((child) => tree(unwrapSingleChild(kids, child)));
		const covered = stages.shared.components.some((inner) => {
			if (inner.name === part.name || !inner.usedBy.includes(part.name)) return false;
			const target = singles.get(inner.name);
			return Boolean(target && childShapes.every((shape) => shape === target.shape));
		});
		if (covered) return { name: part.name, parent: part.usedBy[0] };
	}
	return undefined;
}

/**
 * Pure: drops unpainted single-use shared wrappers nested inside another shared component when
 * every child is already covered by an inner shared part (e.g. Card > List > Row > LabelValuePair),
 * forwarding `usedBy` to the outer shared parent and returning dropped picture file names.
 */
export function dropSingleUseNestedWrappers(
	elements: Elements,
	stages: PlanSections,
	review: Review
): string[] {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const kids = new Map<string, RenderedItem[]>();
	for (const el of elements) kids.set(el.parent, [...(kids.get(el.parent) ?? []), el]);
	const tree = treeReader(elements);
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const dropped = new Set<string>();
	for (;;) {
		const singles = new Map(
			singleSharedParts(byId, tree, stages, visual).map((s) => [s.name, s])
		);
		const hit = findRedundantWrapper(stages, singles, kids, tree);
		if (!hit) break;
		dropped.add(hit.name);
		stages.shared.components = stages.shared.components.filter((c) => c.name !== hit.name);
		for (const part of stages.shared.components) {
			if (!part.usedBy.includes(hit.name)) continue;
			const next = part.usedBy.map((u) => (u === hit.name ? hit.parent : u));
			part.usedBy = [...new Set(next.filter((u) => u !== part.name))];
		}
	}
	if (!dropped.size) return [];
	const files = review.pictures.filter((p) => dropped.has(p.name)).map((p) => p.file);
	review.pictures = review.pictures.filter((p) => !dropped.has(p.name));
	review.visual = review.visual.filter((v) => !dropped.has(v.name));
	return files;
}
