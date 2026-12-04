// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { DuplicateFault, PicturedPart } from './duplicatePartPicture.types';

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
/**
 * Decides which part of a same-kind duplicate pair is at fault: a container duplicating one of its
 * own child items (Task list == Scheduled task row) is always the offending part; otherwise the
 * second part is flagged so the first keeps its picture.
 */
function pairFault(
	a: PicturedPart,
	b: PicturedPart,
	kind: 'main' | 'shared'
): DuplicateFault | undefined {
	if (kind === 'shared' && (wraps(a, b) || wraps(b, a))) return undefined;
	if (kind === 'shared' && a.usedBy?.includes(b.name)) {
		const why = ': pick a container showing multiple items instead of a single item.';
		return {
			part: b.name,
			duplicateOf: a.name,
			reason: b.name + ' has the same picture as ' + a.name + why
		};
	}
	if (kind === 'shared' && b.usedBy?.includes(a.name)) {
		const why = ': pick a container showing multiple items instead of a single item.';
		return {
			part: a.name,
			duplicateOf: b.name,
			reason: a.name + ' has the same picture as ' + b.name + why
		};
	}
	const why = ': each part must picture its own element.';
	return {
		part: b.name,
		duplicateOf: a.name,
		reason: b.name + ' has the same picture as ' + a.name + why
	};
}
/**
 * Finds same-kind parts (two main sections, or two shared components) that cut the exact same box,
 * excluding a structural frame wrapper used by a concrete card. Returns at most one fault per part.
 */
export function duplicatePictureFaults(parts: PicturedPart[]): DuplicateFault[] {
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
				const fault = pairFault(items[i], items[j], kind);
				if (fault && !faults.has(fault.part)) faults.set(fault.part, fault);
			}
		}
	}
	return [...faults.values()];
}
/** Why the scripted plan check refuses a finished plan for duplicate part pictures, if any. */
export function duplicatePictureFault(plan: CheckInput): string | undefined {
	const usedBy = new Map(plan.shared.map((s) => [s.image, s.usedBy]));
	const parts: PicturedPart[] = plan.pictures.slice(1).map((p) => ({
		...p,
		usedBy: usedBy.get(p.file)
	}));
	return duplicatePictureFaults(parts)[0]?.reason;
}
