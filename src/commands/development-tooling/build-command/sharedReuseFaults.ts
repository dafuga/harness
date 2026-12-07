// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind } from './oversizedParts';
import { sameSize, treeReader } from './repeatedInstance';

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

/** Pure: builds a lookup key for composite non-control sibling rows under the same parent. */
export function siblingRowReader(elements: Elements) {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const hasChild = new Set(elements.map((e) => e.parent));
	const tree = treeReader(elements);
	return {
		elementOf(ids: string[]): RenderedItem | undefined {
			return ids.length === 1 ? byId.get(ids[0]) : undefined;
		},
		groupKey(ids: string[]): string | undefined {
			const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
			if (!el || el.parent === '-' || controlKind(el) || !hasChild.has(el.id)) return undefined;
			return `${el.parent}:${tree(el)}`;
		}
	};
}

function sameIdsFault(plan: CheckInput, vis: Map<string, string[]>): string | undefined {
	const seen = new Map<string, CheckInput['shared'][number]>();
	for (const part of plan.shared) {
		const key = sharedIdsKey(vis.get(part.image) ?? []);
		if (!key) continue;
		const prev = seen.get(key);
		if (prev && !wrapsSharedPart(prev, part) && !wrapsSharedPart(part, prev)) {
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
		const prev = group.find(
			(g) => !wrapsSharedPart(g.part, part) && !wrapsSharedPart(part, g.part) && sameSize(g.el, el)
		);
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

/** Pure: self-check fault when two shared entries reuse the same library component, crop the same elements, or split sibling rows. */
export function duplicateSharedReuseFault(
	plan: CheckInput,
	vis?: Map<string, string[]>,
	elements?: Elements
): string | undefined {
	const libFault = sameLibraryFault(plan);
	if (libFault || !vis) return libFault;
	return (
		sameIdsFault(plan, vis) ?? (elements ? siblingRowSplitFault(plan, vis, elements) : undefined)
	);
}
