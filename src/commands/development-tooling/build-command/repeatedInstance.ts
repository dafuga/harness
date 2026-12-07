// @harness-uid u_kw7hf3onif
import type { Elements, RenderedItem } from './designCropCandidates.types';
/** Boxes are rounded outward to whole pixels, so two elements of one size may differ by this much in width or height. */
const sizeRounding = 2;
/** An element this near an edge of a painted box around it lies on that box's border and under its corners. */
const frameReach = 2;
/** A transparent element whose only painted feature is a divider border (e.g. `.row + .row { border-top }`). */
const isDividerOnly = (e: RenderedItem) =>
	Boolean(e.painted && e.style && /(?:^|;)bg:none(?:;|$)/.test(e.style));
/** Tells an element by the tree it holds: tags, roles and fills in order, and no word of its content. */
export function treeReader(elements: Elements) {
	const inside = new Map<string, RenderedItem[]>();
	for (const e of elements) inside.set(e.parent, [...(inside.get(e.parent) ?? []), e]);
	const fill = (e: RenderedItem) => (e.painted && !isDividerOnly(e) ? 'painted' : '');
	const tree = (e: RenderedItem): string =>
		[e.tag, e.role, fill(e), ...(inside.get(e.id) ?? []).map(tree)].join('(') + ')';
	return tree;
}
/** Whether two rendered elements have the same dimensions within rounding. */
export function sameSize(a: Pick<RenderedItem, 'rect'>, b: Pick<RenderedItem, 'rect'>) {
	const near = (x: number, y: number) => Math.abs(x - y) <= sizeRounding;
	return near(a.rect.width, b.rect.width) && near(a.rect.height, b.rect.height);
}
/**
 * The other instances of an element the design repeats: the elements under the same parent that
 * are as large, give or take rounding, and hold the same tree of elements, such as the other rows
 * of a list. A neighbour that is drawn or built otherwise is another part.
 */
export function likeSiblings(elements: Elements, id: string): RenderedItem[] {
	const one = elements.find((e) => e.id === id);
	if (!one) return [];
	const tree = treeReader(elements);
	const shape = tree(one);
	return elements.filter(
		(e) => e.id !== id && e.parent === one.parent && sameSize(e, one) && tree(e) === shape
	);
}
/** Whether two elements hold the same tree of tags, roles and fills, regardless of size. */
export function sameTree(elements: Elements, one: string, other: string): boolean {
	const [a, b] = [one, other].map((id) => elements.find((e) => e.id === id));
	if (!a || !b) return false;
	const tree = treeReader(elements);
	return tree(a) === tree(b);
}
/** Whether two elements are one drawing wherever they lie: as large, give or take rounding, and one tree. */
export function drawnAlike(elements: Elements, one: string, other: string): boolean {
	const [a, b] = [one, other].map((id) => elements.find((e) => e.id === id));
	return Boolean(a && b && sameSize(a, b) && sameTree(elements, one, other));
}
/** How many sides of an element lie on the edge of a painted box around it. */
function framedSides(elements: Elements, one: RenderedItem): number {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const on = new Set<number>();
	for (let up = byId.get(one.parent); up; up = byId.get(up.parent)) {
		if (!up.painted) continue;
		const [e, box] = [one.rect, up.rect];
		const gaps = [e.x - box.x, e.y - box.y];
		gaps.push(box.x + box.width - e.x - e.width, box.y + box.height - e.y - e.height);
		for (const [side, gap] of gaps.entries()) if (Math.abs(gap) <= frameReach) on.add(side);
	}
	return on.size;
}
/**
 * The instance a repeated part is cut from. An instance on the edge of a painted box around it,
 * as the first and last rows of a framed list, holds that box's border line and round corners in
 * its own box, and its picture would show them as its own frame. The picked instance is kept
 * unless another lies on fewer edges; of those the first in the document is taken. With no other
 * instance, or none clearer, the pick stands.
 */
export function clearInstance(elements: Elements, id: string): string {
	const picked = elements.find((e) => e.id === id);
	if (!picked) return id;
	const edges = (e: RenderedItem) => framedSides(elements, e);
	return likeSiblings(elements, id).reduce(
		(clearest, e) => (edges(e) < edges(clearest) ? e : clearest),
		picked
	).id;
}
