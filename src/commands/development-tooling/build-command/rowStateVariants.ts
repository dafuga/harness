// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind } from './oversizedParts';

function styleKey(el: RenderedItem): string {
	if (el.style && el.style.length > 0) return el.style;
	return el.painted ? 'painted' : 'plain';
}

/**
 * Pure: whether two tall row/card elements represent the same interactive row component in
 * different visual states (selected/hover/disabled/needs-you), aligned in the same column.
 */
export function sameRowStateVariant(a: RenderedItem, b: RenderedItem): boolean {
	const kind = controlKind(a);
	if (a.id === b.id || a.tag !== b.tag || !kind || kind !== controlKind(b)) return false;
	if (a.rect.height <= 56 || b.rect.height <= 56) return false;
	if (Math.abs(a.rect.x - b.rect.x) > 8 || Math.abs(a.rect.width - b.rect.width) > 8) return false;
	return Math.abs(a.rect.height - b.rect.height) <= 20;
}

function sharesOwner(a?: string[], b?: string[]): boolean {
	if (!a?.length || !b?.length) return false;
	return a.some((owner) => b.includes(owner));
}

/** Pure: self-check fault when two shared parts represent the same row component in two visual states. */
export function duplicateStateVariantFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
): string | undefined {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const rows: { name: string; usedBy?: string[]; el: RenderedItem }[] = [];
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		if (!el || el.rect.height <= 56) continue;
		const prev = rows.find(
			(r) =>
				sameRowStateVariant(r.el, el) &&
				(styleKey(r.el) !== styleKey(el) || sharesOwner(r.usedBy, part.usedBy))
		);
		if (prev) {
			return `Shared component "${part.name ?? part.image}" duplicates "${prev.name}" in another state (selected/hover/disabled/needs-you): merge them into one shared part with state variants.`;
		}
		rows.push({ name: part.name ?? part.image, usedBy: part.usedBy, el });
	}
	return undefined;
}
