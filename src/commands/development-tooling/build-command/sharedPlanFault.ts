// @harness-uid u_kw7hf3onif
import type { CheckInput, Visual } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import { duplicateSharedReuseFault } from './dedupeSharedReuse';
import { mainSharedOverlapFault } from './mainSharedHygiene';
import { chatBubbleAsCardFault } from './messageBubbleRole';
import { duplicateStateVariantFault } from './rowStateVariants';
import { segmentedControlFault } from './segmentedControlRole';
import { matchSharedLibrary } from './sharedLibraryCatalog';
import { buttonGroupKey, isPlainTextFragment, opaqueDescendantIds } from './sharedPartFilters';
import { singleUseLibraryWrapperFault } from './singleUseLibraryWrapper';
import { duplicateStatusBadgeFault } from './statusBadgeVariants';

const closeCoverPattern = /also covers ["']?(?:close|dismiss)["']?/i;

function visualByImage(visual: Visual[]) {
	return new Map(visual.map((v) => [v.image, v.elementIds ?? []]));
}

function plainTextSharedFault(plan: CheckInput, elements: Elements, vis: Map<string, string[]>) {
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		if (isPlainTextFragment(elements, ids)) {
			return `Shared component "${part.name ?? part.image}" is a plain text fragment: text styles are tokens, not components.`;
		}
	}
	return undefined;
}

function opaqueEmbeddedFault(
	plan: CheckInput,
	elements: Elements,
	visual: Visual[],
	vis: Map<string, string[]>
) {
	const inside = opaqueDescendantIds(elements, plan.main, visual);
	if (!inside.size) return undefined;
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		if (ids.some((id) => inside.has(id))) {
			return `Shared component "${part.name ?? part.image}" decomposes opaque/remote embedded content: keep embedded content as one opaque part.`;
		}
	}
	return undefined;
}

const buttonGroupLabels: Record<string, string> = {
	'button:close': 'close',
	'button:icon': 'icon',
	'button:action': 'action'
};

function singleElementFor(
	byId: Map<string, Elements[number]>,
	vis: Map<string, string[]>,
	image: string
) {
	const ids = vis.get(image) ?? [];
	return ids.length === 1 ? byId.get(ids[0]) : undefined;
}

function unmergedControlFault(plan: CheckInput, elements: Elements, vis: Map<string, string[]>) {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const seen = new Map<string, string>();
	for (const part of plan.shared) {
		const el = singleElementFor(byId, vis, part.image);
		const group = el ? buttonGroupKey(elements, el) : undefined;
		if (!group) continue;
		const prev = seen.get(group);
		if (prev) {
			const kind = buttonGroupLabels[group] ?? 'action';
			return `Unmerged duplicate ${kind} buttons ("${prev}" and "${part.name ?? part.image}"): merge into one button component with variants.`;
		}
		seen.set(group, part.name ?? part.image);
	}
	return undefined;
}

function variantCoversClose(
	v: { label?: string; elementId?: string },
	elements: Elements,
	byId: Map<string, Elements[number]>
): boolean {
	if (/\b(close|dismiss)\b/i.test(v.label ?? '')) return true;
	const vEl = v.elementId ? byId.get(v.elementId) : undefined;
	return Boolean(vEl && buttonGroupKey(elements, vEl) === 'button:close');
}

function closeButtonMergedFault(plan: CheckInput, elements: Elements, vis: Map<string, string[]>) {
	const byId = new Map(elements.map((e) => [e.id, e]));
	for (const part of plan.shared) {
		const el = singleElementFor(byId, vis, part.image);
		if (!el || buttonGroupKey(elements, el) !== 'button:icon') continue;
		const coversClose =
			closeCoverPattern.test(part.description ?? '') ||
			(part.styleVariants ?? []).some((v) => variantCoversClose(v, elements, byId));
		if (coversClose) {
			return `Shared component "${part.name ?? part.image}" merges dialog close X with a different-role icon button: map close X to IconOnlyCloseButton separately.`;
		}
	}
	return undefined;
}

function obviousLibraryMatches(plan: CheckInput, elements: Elements, vis: Map<string, string[]>) {
	const catalog = plan.sharedLibrary ?? [];
	const byId = new Map(elements.map((e) => [e.id, e]));
	const obvious: string[] = [];
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		const name = part.name ?? part.image;
		const hit = matchSharedLibrary({ name }, el, elements, catalog);
		if (hit) obvious.push(`${name} -> ${hit.library}`);
	}
	return obvious;
}

function missingLibraryMatchFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
) {
	if (!plan.sharedLibrary?.length || !plan.shared.length) return undefined;
	if (plan.shared.some((p) => p.decision !== 'new' && Boolean(p.designMatch))) return undefined;
	const obvious = obviousLibraryMatches(plan, elements, vis);
	if (!obvious.length) return undefined;
	return `Plan has 0 design library matches despite obvious shared library matches: ${obvious.join(', ')}.`;
}

/**
 * Pure: validates shared-component plan hygiene (no plain text fragments, no decomposition inside
 * opaque/remote viewports, no unmerged duplicate button rows, and no 0-match plans when obvious
 * shared library matches exist).
 */
export function sharedPlanFault(
	plan: CheckInput,
	elements: Elements,
	visual: Visual[]
): string | undefined {
	const vis = visualByImage(visual);
	const checks: (() => string | undefined)[] = [
		() => plainTextSharedFault(plan, elements, vis),
		() => opaqueEmbeddedFault(plan, elements, visual, vis),
		() => unmergedControlFault(plan, elements, vis),
		() => closeButtonMergedFault(plan, elements, vis),
		() => chatBubbleAsCardFault(plan, elements, vis),
		() => segmentedControlFault(plan, elements, vis),
		() => duplicateStatusBadgeFault(plan, elements, vis),
		() => duplicateStateVariantFault(plan, elements, vis),
		() => singleUseLibraryWrapperFault(plan, elements, vis),
		() => duplicateSharedReuseFault(plan, vis, elements),
		() => mainSharedOverlapFault(plan, elements, vis),
		() => missingLibraryMatchFault(plan, elements, vis)
	];
	for (const check of checks) {
		const hit = check();
		if (hit) return hit;
	}
	return undefined;
}
