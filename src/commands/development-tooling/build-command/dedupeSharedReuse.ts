// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import { heldElements } from './oversizedParts';
import { likeSiblings } from './repeatedInstance';
import type { SharedPart } from './settleSharedParts.types';
import type { PlanSections, Review } from './splitPlanParts.types';
import { dropReviewPictures } from './syncPlanPictures';

const unique = (items: string[]) => [...new Set(items)];
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const wrapperName = /\b(card|frame|panel|box|shell|surface|container|wrapper)\b/i;
const isWrapperName = (name: string) => wrapperName.test(name.replace(/([a-z])([A-Z])/g, '$1 $2'));
const wraps = (a: { name?: string; usedBy?: string[] }, b: { name?: string }) =>
	Boolean(a.name && b.name && isWrapperName(a.name) && a.usedBy?.includes(b.name));
const idsKey = (ids: string[]) => (ids.length ? [...new Set(ids)].sort().join(',') : undefined);
const boxKey = (pic?: { x: number; y: number; width: number; height: number }) =>
	pic && pic.width > 0 && pic.height > 0
		? [pic.x, pic.y, pic.width, pic.height].join(',')
		: undefined;

function libraryKey(part: { decision?: string; library?: string; designMatch?: string | null }) {
	if (part.decision === 'new') return undefined;
	const name = (part.library ?? part.designMatch ?? '').trim();
	return name ? name.toLowerCase() : undefined;
}

const isAutoSplitNote = (desc: string, keptName: string) =>
	desc.trim().toLowerCase().startsWith('the ') &&
	desc.toLowerCase().includes(`inside ${keptName.toLowerCase()}`);

function mergeDescription(kept: SharedPart, dup: SharedPart) {
	const incoming = dup.description.trim();
	if (!incoming || isAutoSplitNote(incoming, kept.name)) return;
	if (kept.description.toLowerCase().includes(incoming.toLowerCase())) return;
	kept.description = `${kept.description}${kept.description.endsWith('.') ? ' ' : '. '}${incoming}`;
}

const rewriteUsers = (users: string[], dup: string, kept: string, fallback: string[]) => {
	const next = unique(users.map((u) => (u === dup ? kept : u)).filter((u) => u && u !== kept));
	return next.length ? next : [...fallback];
};

function mergeVariants<T extends { elementId: string; usedBy: string[] }>(
	target: T[],
	incoming: T[] | undefined,
	ctx: { dup: SharedPart; kept: SharedPart; held: Set<string>; keyOf: (v: T) => string }
) {
	for (const v of incoming ?? []) {
		if (ctx.held.has(v.elementId)) continue;
		const usedBy = rewriteUsers(v.usedBy, ctx.dup.name, ctx.kept.name, ctx.kept.usedBy);
		const existing = target.find((x) => ctx.keyOf(x) === ctx.keyOf(v));
		if (existing) existing.usedBy = unique([...existing.usedBy, ...usedBy]);
		else target.push({ ...v, usedBy });
	}
}

type RankedPart = {
	part: SharedPart;
	index: number;
	ids: string[];
	held: Set<string>;
	fromCode: boolean;
	box?: string;
};
const decisionOrder: Record<string, number> = { reuse: 0, adapt: 1 };
const decisionRank = (p: SharedPart) => (p.library.trim() ? (decisionOrder[p.decision] ?? 2) : 3);
const isContainedInOther = (item: RankedPart, group: RankedPart[]) =>
	Boolean(item.ids.length) &&
	group.some((o) => o.part.name !== item.part.name && item.ids.every((id) => o.held.has(id)));

function pickPrimary(group: RankedPart[]): RankedPart {
	const rank = (a: RankedPart, b: RankedPart) =>
		Number(isContainedInOther(a, group)) - Number(isContainedInOther(b, group)) ||
		decisionRank(a.part) - decisionRank(b.part) ||
		Number(sameText(b.part.name, b.part.library)) - Number(sameText(a.part.name, a.part.library)) ||
		Number(a.fromCode) - Number(b.fromCode) ||
		b.part.usedBy.length - a.part.usedBy.length ||
		a.index - b.index;
	return [...group].sort(rank)[0];
}

function rewriteCallerRefs(allParts: SharedPart[], keptName: string, dupName: string) {
	for (const other of allParts) {
		if (other.name === keptName || other.name === dupName || !other.usedBy.includes(dupName))
			continue;
		other.usedBy = unique(
			other.usedBy.map((u) => (u === dupName ? keptName : u)).filter((u) => u !== other.name)
		);
	}
}

function mergeDuplicateInto(kept: RankedPart, dup: SharedPart, allParts: SharedPart[]) {
	const sameLib = libraryKey(dup) === libraryKey(kept.part);
	if (sameLib && dup.decision === 'adapt' && kept.part.decision === 'reuse')
		kept.part.decision = 'adapt';
	kept.part.usedBy = rewriteUsers(
		[...kept.part.usedBy, ...dup.usedBy],
		dup.name,
		kept.part.name,
		kept.part.usedBy
	);
	mergeDescription(kept.part, dup);
	const base = { dup, kept: kept.part, held: kept.held };
	if (dup.sizeVariants?.length)
		mergeVariants((kept.part.sizeVariants ??= []), dup.sizeVariants, {
			...base,
			keyOf: (v) => v.size
		});
	if (dup.styleVariants?.length)
		mergeVariants((kept.part.styleVariants ??= []), dup.styleVariants, {
			...base,
			keyOf: (v) => v.style
		});
	rewriteCallerRefs(allParts, kept.part.name, dup.name);
}

function elementsOverlap(a: RankedPart, b: RankedPart): boolean {
	return (
		a.ids.some((id) => b.held.has(id)) ||
		b.ids.some((id) => a.held.has(id)) ||
		Boolean(a.box && a.box === b.box)
	);
}

function isSingleItemContainerPair(elements: Elements, a: RankedPart, b: RankedPart): boolean {
	if (a.ids.length !== 1 || b.ids.length !== 1 || a.ids[0] === b.ids[0]) return false;
	return (
		(a.held.has(b.ids[0]) && likeSiblings(elements, b.ids[0]).length === 0) ||
		(b.held.has(a.ids[0]) && likeSiblings(elements, a.ids[0]).length === 0)
	);
}

function rankParts(elements: Elements, stages: PlanSections, review: Review): RankedPart[] {
	const visByName = new Map(review.visual.map((v) => [v.name, v]));
	const picByName = new Map(review.pictures.map((p) => [p.name, p]));
	return stages.shared.components.map((part, index) => {
		const vis = visByName.get(part.name);
		const ids = vis?.elementIds ?? [];
		const held = new Set(heldElements(elements, ids).map((e) => e.id));
		return {
			part,
			index,
			ids,
			held,
			fromCode: vis?.model === 'code',
			box: boxKey(picByName.get(part.name))
		};
	});
}

function mergeByKey(
	ranked: RankedPart[],
	keyOf: (item: RankedPart) => string | undefined,
	canMerge: (primary: RankedPart, item: RankedPart) => boolean,
	ctx: { allParts: SharedPart[]; dropped: Set<string> }
) {
	const groups = new Map<string, RankedPart[]>();
	for (const item of ranked) {
		if (ctx.dropped.has(item.part.name)) continue;
		const key = keyOf(item);
		if (!key) continue;
		const list = groups.get(key) ?? [];
		list.push(item);
		groups.set(key, list);
	}
	for (const group of groups.values()) {
		if (group.length < 2) continue;
		const primary = pickPrimary(group);
		for (const item of group) {
			if (item.part.name === primary.part.name || !canMerge(primary, item)) continue;
			mergeDuplicateInto(primary, item.part, ctx.allParts);
			ctx.dropped.add(item.part.name);
		}
	}
}

/**
 * Pure: merges shared-component entries that reuse the same existing shared library component
 * (or overlapping adapt/reuse entries) or crop the same element IDs / identical bounding box
 * (even under different matches) before `checkDesignPlan` / `partsSheetReview`.
 */
export function dedupeSharedReuseEntries(
	elements: Elements,
	stages: PlanSections,
	review: Review
): string[] {
	const ctx = { allParts: stages.shared.components, dropped: new Set<string>() };
	const ranked = rankParts(elements, stages, review);
	const notWrapped = (a: RankedPart, b: RankedPart) =>
		!wraps(a.part, b.part) && !wraps(b.part, a.part);
	mergeByKey(
		ranked,
		(r) => libraryKey(r.part),
		(a, b) => (a.part.decision === 'reuse' && b.part.decision === 'reuse') || elementsOverlap(a, b),
		ctx
	);
	mergeByKey(ranked, (r) => idsKey(r.ids), notWrapped, ctx);
	mergeByKey(
		ranked,
		(r) => r.box,
		(a, b) => notWrapped(a, b) && !isSingleItemContainerPair(elements, a, b),
		ctx
	);
	if (!ctx.dropped.size) return [];
	stages.shared.components = stages.shared.components.filter((p) => !ctx.dropped.has(p.name));
	return dropReviewPictures(review, ctx.dropped, 'shared');
}

function sameIdsFault(plan: CheckInput, vis: Map<string, string[]>): string | undefined {
	const seen = new Map<string, CheckInput['shared'][number]>();
	for (const part of plan.shared) {
		const key = idsKey(vis.get(part.image) ?? []);
		if (!key) continue;
		const prev = seen.get(key);
		if (prev && !wraps(prev, part) && !wraps(part, prev)) {
			return `Duplicate shared components ("${prev.name ?? prev.image}" and "${part.name ?? part.image}") crop the same elements (${key}): merge them into one shared entry.`;
		}
		seen.set(key, part);
	}
	return undefined;
}

/** Pure: self-check fault when two shared entries reuse the same library component or crop the same elements. */
export function duplicateSharedReuseFault(
	plan: CheckInput,
	vis?: Map<string, string[]>
): string | undefined {
	const seen = new Map<string, string>();
	for (const part of plan.shared) {
		const key = part.decision === 'reuse' ? libraryKey(part) : undefined;
		if (!key) continue;
		const prev = seen.get(key);
		if (prev) {
			const lib = (part.designMatch ?? '').trim();
			return `Duplicate shared components ("${prev}" and "${part.name ?? part.image}") both reuse "${lib}": merge them into one shared entry.`;
		}
		seen.set(key, part.name ?? part.image);
	}
	return vis ? sameIdsFault(plan, vis) : undefined;
}
