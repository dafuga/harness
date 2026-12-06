// @harness-uid u_kw7hf3onif
import type { CheckInput, Visual } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import type { DuplicateFault, PicturedPart } from './duplicatePartPicture.types';
import { likeSiblings } from './repeatedInstance';

/** Structural wrapper primitives that legitimately share the exact outer box of a concrete part they wrap. */
const wrapperName = /\b(frame|shell|surface|wrapper)\b/i;

function kindOf(file: string): 'main' | 'shared' | undefined {
	if (file.startsWith('main-')) return 'main';
	if (file.startsWith('shared-')) return 'shared';
	return undefined;
}
const boxKey = (p: PicturedPart) => [p.x, p.y, p.width, p.height].join(',');
const wraps = (wrapper: PicturedPart, concrete: PicturedPart) =>
	wrapperName.test(wrapper.name) && Boolean(wrapper.usedBy?.includes(concrete.name));

function isStrictAncestor(elements: Elements, ancestorId: string, childId: string): boolean {
	if (ancestorId === childId) return false;
	const parent = new Map(elements.map((e) => [e.id, e.parent]));
	for (let up = parent.get(childId); up && up !== '-'; up = parent.get(up)) {
		if (up === ancestorId) return true;
	}
	return false;
}

/** True when a container and its sole child item unavoidably share one outer crop because no sibling items exist. */
function singleItemPair(
	elements: Elements | undefined,
	container: PicturedPart,
	item: PicturedPart
): boolean {
	if (!elements || container.ids?.length !== 1 || item.ids?.length !== 1) return false;
	const [containerId, itemId] = [container.ids[0], item.ids[0]];
	return (
		isStrictAncestor(elements, containerId, itemId) && likeSiblings(elements, itemId).length === 0
	);
}

function sharedContainerFault(
	container: PicturedPart,
	item: PicturedPart,
	elements?: Elements
): DuplicateFault | undefined {
	if (singleItemPair(elements, container, item)) return undefined;
	const why = ': pick a container showing multiple items instead of a single item.';
	return {
		part: container.name,
		duplicateOf: item.name,
		reason: container.name + ' has the same picture as ' + item.name + why
	};
}

function sharedPairFault(
	a: PicturedPart,
	b: PicturedPart,
	elements?: Elements
): DuplicateFault | undefined {
	if (wraps(a, b) || wraps(b, a)) return undefined;
	if (a.usedBy?.includes(b.name)) return sharedContainerFault(b, a, elements);
	if (b.usedBy?.includes(a.name)) return sharedContainerFault(a, b, elements);
	const why = ': each part must picture its own element.';
	return { part: b.name, duplicateOf: a.name, reason: b.name + ' has the same picture as ' + a.name + why };
}

/**
 * Decides which part of a same-kind duplicate pair is at fault: a container duplicating one of its
 * own child items (Task list == Scheduled task row) is always the offending part; otherwise the
 * second part is flagged so the first keeps its picture.
 */
function pairFault(
	a: PicturedPart,
	b: PicturedPart,
	kind: 'main' | 'shared',
	elements?: Elements
): DuplicateFault | undefined {
	if (a.sha256 && b.sha256 && a.sha256 !== b.sha256) return undefined;
	if (kind === 'shared') return sharedPairFault(a, b, elements);
	if (singleItemPair(elements, a, b) || singleItemPair(elements, b, a)) return undefined;
	const why = ': each part must picture its own element.';
	return {
		part: b.name,
		duplicateOf: a.name,
		reason: b.name + ' has the same picture as ' + a.name + why
	};
}
/**
 * Finds same-kind parts (two main sections, or two shared components) that cut the exact same box
 * and pixels, excluding a structural frame wrapper used by a concrete card or a single-item
 * container wrapping its sole child. Returns at most one fault per part.
 */
export function duplicatePictureFaults(
	parts: PicturedPart[],
	elements?: Elements
): DuplicateFault[] {
	const groups = new Map<string, { kind: 'main' | 'shared'; items: PicturedPart[] }>();
	for (const p of parts) {
		const kind = kindOf(p.file);
		if (!kind) continue;
		const key = kind + ':' + boxKey(p);
		const entry = groups.get(key) ?? { kind, items: [] };
		entry.items.push(p);
		groups.set(key, entry);
	}
	const faults = new Map<string, DuplicateFault>();
	for (const { kind, items } of groups.values()) {
		for (let i = 0; i < items.length; i++) {
			for (let j = i + 1; j < items.length; j++) {
				const fault = pairFault(items[i], items[j], kind, elements);
				if (fault && !faults.has(fault.part)) faults.set(fault.part, fault);
			}
		}
	}
	return [...faults.values()];
}
/** Why the scripted plan check refuses a finished plan for duplicate part pictures, if any. */
export function duplicatePictureFault(
	plan: CheckInput,
	elements?: Elements,
	visual?: Visual[]
): string | undefined {
	const usedBy = new Map(plan.shared.map((s) => [s.image, s.usedBy]));
	const idsByImage = new Map((visual ?? []).map((v) => [v.image, v.elementIds]));
	const parts: PicturedPart[] = plan.pictures.slice(1).map((p) => ({
		...p,
		usedBy: usedBy.get(p.file),
		ids: idsByImage.get(p.file)
	}));
	return duplicatePictureFaults(parts, elements)[0]?.reason;
}
