// @harness-uid u_kw7hf3onif
import { designTree, elementRole } from './buildDesignTree';
import { onBoard } from './buildLayoutSlot';
import type { BuildRows, DesignElement } from './buildPartRows.types';
import { partRegions } from './buildPartSlots';
import type { JudgedBuildRows, PartUsesInput, UnshownUse } from './buildPartUses.types';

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
	const region = partRegions(input);
	const layouts = plan.filter((part) => part.kind === 'layout' && !part.slot && !onBoard(part));
	const layoutRoots = new Map(layouts.map((l) => [l.name, new Set(roots.get(l.name) ?? [])]));
	return plan.flatMap((part) => {
		const ownIds = roots.get(part.name) ?? [];
		const own = ownIds.flatMap((id) => tree.byId.get(id) ?? []);
		const like = new Set(own.map(elementRole).filter(Boolean));
		const shown = (element: DesignElement) =>
			own.includes(element) || like.has(elementRole(element));
		const inLayout = (user: string) =>
			part.kind !== 'layout' &&
			!onBoard(part) &&
			ownIds.length > 0 &&
			!roots.get(user)?.length &&
			layouts.some(
				(l) =>
					l.name !== part.name &&
					l.usedBy.includes(user) &&
					!part.usedBy.includes(l.name) &&
					layoutRoots.get(l.name)!.size > 0 &&
					ownIds.every((id) => tree.inside(layoutRoots.get(l.name)!, id))
			);
		return part.usedBy
			.filter(
				(user) =>
					inLayout(user) ||
					(like.size &&
						roots.get(user)?.length &&
						![user, ...composers(usedBy, user)].flatMap(region).some(shown))
			)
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
