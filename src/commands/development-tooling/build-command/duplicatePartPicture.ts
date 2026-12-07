// @harness-uid u_kw7hf3onif
import type { CheckInput, Visual } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import type { DuplicateFault, PicturedPart } from './duplicatePartPicture.types';
import { isListPartName, isStrictAncestor, listSingleChildMatch } from './listPartCrop';
import { likeSiblings } from './repeatedInstance';

/** Structural wrapper primitives that legitimately share the exact outer box of a concrete part they wrap. */
const wrapperName = /\b(card|frame|panel|box|shell|surface|container|wrapper)\b/i;
const isWrapperName = (name: string) =>
	wrapperName.test(name.replace(/([a-z])([A-Z])/g, '$1 $2'));

function kindOf(file: string): 'main' | 'shared' | undefined {
	if (file.startsWith('main-')) return 'main';
	if (file.startsWith('shared-')) return 'shared';
	return undefined;
}
const boxKey = (p: PicturedPart) => [p.x, p.y, p.width, p.height].join(',');
const wraps = (wrapper: PicturedPart, concrete: PicturedPart) =>
	isWrapperName(wrapper.name) &&
	!isListPartName(concrete.name) &&
	Boolean(wrapper.usedBy?.includes(concrete.name));
const wrapsMultiple = (wrapper: PicturedPart, concrete: PicturedPart) =>
	wraps(wrapper, concrete) && (wrapper.usedBy?.length ?? 0) > 1;

function boxInside(inner: PicturedPart, outer: PicturedPart): boolean {
	return (
		inner.x >= outer.x &&
		inner.y >= outer.y &&
		inner.x + inner.width <= outer.x + outer.width &&
		inner.y + inner.height <= outer.y + outer.height
	);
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

const wrapFault = (frame: PicturedPart, card: PicturedPart): DuplicateFault => ({
	part: frame.name, duplicateOf: card.name,
	reason: `${frame.name} has the same picture as ${card.name}: plan ${card.name} as one part composing ${frame.name} without a separate crop for ${frame.name}.`
});
function sharedPairFault(a: PicturedPart, b: PicturedPart, elements?: Elements): DuplicateFault | undefined {
	if (wraps(a, b)) return wrapFault(a, b);
	if (wraps(b, a)) return wrapFault(b, a);
	if (a.usedBy?.includes(b.name)) return sharedContainerFault(b, a, elements);
	if (b.usedBy?.includes(a.name)) return sharedContainerFault(a, b, elements);
	return { part: b.name, duplicateOf: a.name, reason: b.name + ' has the same picture as ' + a.name + ': each part must picture its own element.' };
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
function crossKindFault(
	mainPart: PicturedPart,
	sharedPart: PicturedPart,
	elements?: Elements
): DuplicateFault | undefined {
	if (singleItemPair(elements, mainPart, sharedPart) || singleItemPair(elements, sharedPart, mainPart))
		return undefined;
	if (boxKey(mainPart) === boxKey(sharedPart)) {
		if (wrapsMultiple(sharedPart, mainPart)) return undefined;
		if (mainPart.sha256 && sharedPart.sha256 && mainPart.sha256 !== sharedPart.sha256) return undefined;
		return {
			part: mainPart.name,
			duplicateOf: sharedPart.name,
			reason: `${mainPart.name} has the same picture as shared component ${sharedPart.name}: a part is either page-specific or shared, never both.`
		};
	}
	if (!isWrapperName(sharedPart.name) && boxInside(mainPart, sharedPart)) {
		return {
			part: mainPart.name,
			duplicateOf: sharedPart.name,
			reason: `${mainPart.name} duplicates shared component ${sharedPart.name} (contained inside its crop): drop the overlapping page part.`
		};
	}
	return undefined;
}

function addSameKindFaults(
	parts: PicturedPart[],
	elements: Elements | undefined,
	faults: Map<string, DuplicateFault>
) {
	const groups = new Map<string, { kind: 'main' | 'shared'; items: PicturedPart[] }>();
	for (const p of parts) {
		const kind = kindOf(p.file);
		if (!kind) continue;
		const key = kind + ':' + boxKey(p);
		const entry = groups.get(key) ?? { kind, items: [] };
		entry.items.push(p);
		groups.set(key, entry);
	}
	for (const { kind, items } of groups.values()) {
		for (let i = 0; i < items.length; i++) {
			for (let j = i + 1; j < items.length; j++) {
				const fault = pairFault(items[i], items[j], kind, elements);
				if (fault && !faults.has(fault.part)) faults.set(fault.part, fault);
			}
		}
	}
}

function listChildFaultFor(
	p: PicturedPart,
	pool: PicturedPart[],
	elements: Elements
): DuplicateFault | undefined {
	if (kindOf(p.file) !== 'shared' || !isListPartName(p.name)) return undefined;
	if (p.ids?.length !== 1 || !likeSiblings(elements, p.ids[0]).length) return undefined;
	const others = pool.filter((o) => o !== p).map((o) => ({ name: o.name, ids: o.ids ?? [] }));
	const match = listSingleChildMatch(elements, p.ids[0], others);
	if (!match) return undefined;
	return {
		part: p.name,
		duplicateOf: match,
		reason: `${p.name} crops one repeated child instead of the list container, duplicating ${match}: pick the container with all its repeated children.`
	};
}

function addListChildFaults(
	parts: PicturedPart[],
	elements: Elements | undefined,
	crossKind: boolean,
	faults: Map<string, DuplicateFault>
) {
	if (!elements) return;
	const pool = crossKind ? parts : parts.filter((p) => kindOf(p.file) === 'shared');
	for (const p of parts) {
		if (faults.has(p.name)) continue;
		const fault = listChildFaultFor(p, pool, elements);
		if (fault) faults.set(fault.part, fault);
	}
}

/**
 * Finds duplicate or overlapping part crops across same-kind pairs and cross-kind main/shared pairs,
 * excluding a structural frame wrapper strictly enclosing a smaller main section or a single-item
 * container wrapping its sole child. Returns at most one fault per part.
 */
export function duplicatePictureFaults(
	parts: PicturedPart[],
	elements?: Elements,
	options?: { crossKind?: boolean }
): DuplicateFault[] {
	const faults = new Map<string, DuplicateFault>();
	addSameKindFaults(parts, elements, faults);
	addListChildFaults(parts, elements, options?.crossKind !== false, faults);
	if (options?.crossKind === false) return [...faults.values()];
	const mains = parts.filter((p) => kindOf(p.file) === 'main');
	const shareds = parts.filter((p) => kindOf(p.file) === 'shared');
	for (const m of mains) {
		for (const s of shareds) {
			const fault = crossKindFault(m, s, elements);
			if (fault && !faults.has(fault.part)) faults.set(fault.part, fault);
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
