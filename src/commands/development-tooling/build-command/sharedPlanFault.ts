// @harness-uid u_kw7hf3onif
import type { CheckInput, Visual } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import { matchSharedLibrary } from './sharedLibraryCatalog';
import { buttonGroupKey, isPlainTextFragment, opaqueDescendantIds } from './sharedPartFilters';
import { singleUseLibraryWrapperFault } from './singleUseLibraryWrapper';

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

function unmergedControlFault(plan: CheckInput, elements: Elements, vis: Map<string, string[]>) {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const seen = new Map<string, string>();
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		const group = el ? buttonGroupKey(elements, el) : undefined;
		if (!group) continue;
		const prev = seen.get(group);
		if (prev) {
			return `Unmerged duplicate ${group === 'button:icon' ? 'icon' : 'action'} buttons ("${prev}" and "${part.name ?? part.image}"): merge into one button component with variants.`;
		}
		seen.set(group, part.name ?? part.image);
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
	return (
		plainTextSharedFault(plan, elements, vis) ??
		opaqueEmbeddedFault(plan, elements, visual, vis) ??
		unmergedControlFault(plan, elements, vis) ??
		singleUseLibraryWrapperFault(plan, elements, vis) ??
		missingLibraryMatchFault(plan, elements, vis)
	);
}
