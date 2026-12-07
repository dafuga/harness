// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import { heldElements } from './oversizedParts';
import type { SharedPart, SizeVariant, StyleVariant } from './settleSharedParts.types';
import type { PlanSections, Review } from './splitPlanParts.types';
import { dropReviewPictures } from './syncPlanPictures';

const unique = (items: string[]) => [...new Set(items)];
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function libraryKey(part: { decision?: string; library?: string; designMatch?: string | null }) {
	if (part.decision === 'new') return undefined;
	const name = (part.library ?? part.designMatch ?? '').trim();
	return name ? name.toLowerCase() : undefined;
}

function isAutoSplitNote(desc: string, keptName: string): boolean {
	const prefix = `inside ${keptName.toLowerCase()}`;
	return desc.trim().toLowerCase().startsWith('the ') && desc.toLowerCase().includes(prefix);
}

function mergeDescription(kept: SharedPart, dup: SharedPart) {
	const incoming = dup.description.trim();
	if (!incoming || isAutoSplitNote(incoming, kept.name)) return;
	if (kept.description.toLowerCase().includes(incoming.toLowerCase())) return;
	const sep = kept.description.endsWith('.') ? ' ' : '. ';
	kept.description = `${kept.description}${sep}${incoming}`;
}

function rewriteUsers(users: string[], dupName: string, keptName: string, fallback: string[]) {
	const next = unique(
		users.map((u) => (u === dupName ? keptName : u)).filter((u) => u && u !== keptName)
	);
	return next.length ? next : [...fallback];
}

function mergeSizeVariants(kept: SharedPart, dup: SharedPart, keptHeld: Set<string>): void {
	for (const v of dup.sizeVariants ?? []) {
		if (keptHeld.has(v.elementId)) continue;
		const variants = (kept.sizeVariants ??= []);
		const usedBy = rewriteUsers(v.usedBy, dup.name, kept.name, kept.usedBy);
		const existing = variants.find((x) => x.size === v.size);
		if (existing) existing.usedBy = unique([...existing.usedBy, ...usedBy]);
		else variants.push({ ...v, usedBy } satisfies SizeVariant);
	}
}

function mergeStyleVariants(kept: SharedPart, dup: SharedPart, keptHeld: Set<string>): void {
	for (const v of dup.styleVariants ?? []) {
		if (keptHeld.has(v.elementId)) continue;
		const variants = (kept.styleVariants ??= []);
		const usedBy = rewriteUsers(v.usedBy, dup.name, kept.name, kept.usedBy);
		const existing = variants.find((x) => x.style === v.style);
		if (existing) existing.usedBy = unique([...existing.usedBy, ...usedBy]);
		else variants.push({ ...v, usedBy } satisfies StyleVariant);
	}
}

type RankedPart = {
	part: SharedPart;
	index: number;
	ids: string[];
	held: Set<string>;
	fromCode: boolean;
};

function isContainedInOther(item: RankedPart, group: RankedPart[]): boolean {
	if (!item.ids.length) return false;
	return group.some(
		(other) => other.part.name !== item.part.name && item.ids.every((id) => other.held.has(id))
	);
}

function pickPrimary(group: RankedPart[]): RankedPart {
	return [...group].sort((a, b) => {
		const containedDiff =
			Number(isContainedInOther(a, group)) - Number(isContainedInOther(b, group));
		if (containedDiff) return containedDiff;
		const exactDiff =
			Number(sameText(b.part.name, b.part.library)) - Number(sameText(a.part.name, a.part.library));
		if (exactDiff) return exactDiff;
		const codeDiff = Number(a.fromCode) - Number(b.fromCode);
		if (codeDiff) return codeDiff;
		return a.index - b.index;
	})[0];
}

function mergeDuplicateInto(kept: RankedPart, dup: SharedPart, allParts: SharedPart[]) {
	if (dup.decision === 'adapt' && kept.part.decision === 'reuse') kept.part.decision = 'adapt';
	kept.part.usedBy = rewriteUsers(
		[...kept.part.usedBy, ...dup.usedBy],
		dup.name,
		kept.part.name,
		kept.part.usedBy
	);
	mergeDescription(kept.part, dup);
	mergeSizeVariants(kept.part, dup, kept.held);
	mergeStyleVariants(kept.part, dup, kept.held);
	for (const other of allParts) {
		if (other.name === kept.part.name || other.name === dup.name) continue;
		if (!other.usedBy.includes(dup.name)) continue;
		other.usedBy = unique(
			other.usedBy.map((u) => (u === dup.name ? kept.part.name : u)).filter((u) => u !== other.name)
		);
	}
}

function groupByLibrary(elements: Elements, stages: PlanSections, review: Review) {
	const visByName = new Map(review.visual.map((v) => [v.name, v]));
	const groups = new Map<string, RankedPart[]>();
	for (const [index, part] of stages.shared.components.entries()) {
		const key = libraryKey(part);
		if (!key) continue;
		const vis = visByName.get(part.name);
		const ids = vis?.elementIds ?? [];
		const held = new Set(heldElements(elements, ids).map((e) => e.id));
		const list = groups.get(key) ?? [];
		list.push({ part, index, ids, held, fromCode: vis?.model === 'code' });
		groups.set(key, list);
	}
	return groups;
}

/**
 * Pure: merges shared-component entries that reuse or adapt the same existing shared library
 * component (for example `TextInput` and an auto-split `TextInput input` child) into one shared
 * entry before `checkDesignPlan` / `partsSheetReview`, dropping duplicate pictures.
 */
export function dedupeSharedReuseEntries(
	elements: Elements,
	stages: PlanSections,
	review: Review
): string[] {
	const dropped = new Set<string>();
	for (const group of groupByLibrary(elements, stages, review).values()) {
		if (group.length < 2) continue;
		const primary = pickPrimary(group);
		for (const item of group) {
			if (item.part.name === primary.part.name) continue;
			mergeDuplicateInto(primary, item.part, stages.shared.components);
			dropped.add(item.part.name);
		}
	}
	if (!dropped.size) return [];
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	return dropReviewPictures(review, dropped, 'shared');
}

/** Pure: self-check fault when two shared entries reuse or adapt the same library component. */
export function duplicateSharedReuseFault(plan: CheckInput): string | undefined {
	const seen = new Map<string, string>();
	for (const part of plan.shared) {
		const key = libraryKey(part);
		if (!key) continue;
		const prev = seen.get(key);
		if (prev) {
			const lib = (part.designMatch ?? '').trim();
			return `Duplicate shared components ("${prev}" and "${part.name ?? part.image}") both reuse/adapt "${lib}": merge them into one shared entry.`;
		}
		seen.set(key, part.name ?? part.image);
	}
	return undefined;
}
