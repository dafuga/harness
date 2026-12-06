// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind, heldElements } from './oversizedParts';
import type { SharedPart } from './settleSharedParts.types';
import type { PlanSections, Review } from './splitPlanParts.types';
import { dropReviewPictures } from './syncPlanPictures';

const statusBadgeRef = /^statusbadge$/i;
const filterOrToggleHint = /\b(filter|toggle|show\s+done)\b/i;

function visibleText(elements: Elements, el: RenderedItem): string {
	return heldElements(elements, [el.id])
		.map((item) => item.text.trim())
		.filter(Boolean)
		.join(' ');
}

function styleOf(el: RenderedItem): string {
	return el.style && el.style.length > 0 ? el.style : 'painted';
}

/** Pure: whether an element is a compact non-control painted status/day/due pill. */
export function isNonControlStatusPill(el: RenderedItem, elements: Elements): boolean {
	if (controlKind(el) || !el.painted || el.opaque) return false;
	if (el.rect.height > 36 || el.rect.width > 220) return false;
	const held = heldElements(elements, [el.id]);
	if (held.some((item) => Boolean(controlKind(item)))) return false;
	const text = visibleText(elements, el);
	return Boolean(text) && text.length <= 40;
}

function sameBadgeGeometry(a: RenderedItem, b: RenderedItem): boolean {
	return a.tag === b.tag && Math.abs(a.rect.height - b.rect.height) <= 4;
}

function isFilterChipPart(part: {
	name?: string;
	description?: string;
	library?: string;
	designMatch?: string | null;
}): boolean {
	const text = `${part.name ?? ''} ${part.description ?? ''} ${part.library ?? ''} ${part.designMatch ?? ''}`;
	return filterOrToggleHint.test(text);
}

function addBadgeStyleVariant(
	primary: { part: SharedPart; el: RenderedItem },
	el: RenderedItem,
	elements: Elements,
	usedBy: string[]
) {
	const style = styleOf(el);
	const label = visibleText(elements, el);
	if (style !== styleOf(primary.el)) {
		const variants = (primary.part.styleVariants ??= []);
		const existing = variants.find((v) => v.style === style);
		if (existing) existing.usedBy = [...new Set([...existing.usedBy, ...usedBy])];
		else variants.push({ style, ...(label ? { label } : {}), elementId: el.id, usedBy: [...new Set(usedBy)] });
	}
	if (label && !primary.part.description.toLowerCase().includes(label.toLowerCase())) {
		const sep = primary.part.description.endsWith('.') ? ' ' : '. ';
		primary.part.description = `${primary.part.description}${sep}Also covers "${label}".`;
	}
}

function singlePillFor(
	byId: Map<string, RenderedItem>,
	ids: string[],
	elements: Elements
): RenderedItem | undefined {
	const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
	return el && isNonControlStatusPill(el, elements) ? el : undefined;
}

function findPrimaryBadge(
	components: SharedPart[],
	byId: Map<string, RenderedItem>,
	vis: Map<string, string[]>,
	elements: Elements
): { part: SharedPart; el: RenderedItem } | undefined {
	for (const part of components) {
		if (!statusBadgeRef.test(part.library) && !statusBadgeRef.test(part.name)) continue;
		const el = singlePillFor(byId, vis.get(part.name) ?? [], elements);
		if (el) return { part, el };
	}
	return undefined;
}

function isMergeableBadgePart(part: { decision?: string; library?: string; designMatch?: string | null }): boolean {
	if (isFilterChipPart(part)) return false;
	const ref = part.library ?? part.designMatch ?? '';
	return part.decision === 'new' || !ref || statusBadgeRef.test(ref);
}

/**
 * Pure: merges new or duplicate non-control badge/chip variants (such as DayChip) into the
 * planned StatusBadge as style variants instead of inventing a separate chip component.
 */
export function mergeStatusBadgeVariants(
	elements: Elements,
	stages: PlanSections,
	review: Review
): string[] {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const primary = findPrimaryBadge(stages.shared.components, byId, vis, elements);
	if (!primary) return [];
	const dropped = new Set<string>();
	for (const part of stages.shared.components) {
		if (part.name === primary.part.name || !isMergeableBadgePart(part)) continue;
		const el = singlePillFor(byId, vis.get(part.name) ?? [], elements);
		if (!el || !sameBadgeGeometry(primary.el, el)) continue;
		primary.part.usedBy = [...new Set([...primary.part.usedBy, ...part.usedBy])];
		addBadgeStyleVariant(primary, el, elements, part.usedBy);
		dropped.add(part.name);
	}
	if (!dropped.size) return [];
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	for (const part of stages.shared.components) {
		part.usedBy = [...new Set(part.usedBy.map((u) => (dropped.has(u) ? primary.part.name : u)))].filter(
			(u) => u !== part.name
		);
	}
	return dropReviewPictures(review, dropped, 'shared');
}

function findPlannedBadgeRow(
	plan: CheckInput,
	byId: Map<string, RenderedItem>,
	vis: Map<string, string[]>,
	elements: Elements
) {
	for (const part of plan.shared) {
		if (!statusBadgeRef.test(part.designMatch ?? '') && !statusBadgeRef.test(part.name ?? '')) continue;
		const el = singlePillFor(byId, vis.get(part.image) ?? [], elements);
		if (el) return { part, el };
	}
	return undefined;
}

/** Pure: self-check fault when a new chip/badge duplicates StatusBadge with another tone/style. */
export function duplicateStatusBadgeFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
): string | undefined {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const primary = findPlannedBadgeRow(plan, byId, vis, elements);
	if (!primary) return undefined;
	const badgeName = primary.part.name ?? primary.part.image;
	for (const part of plan.shared) {
		if (part === primary.part || !isMergeableBadgePart(part)) continue;
		const el = singlePillFor(byId, vis.get(part.image) ?? [], elements);
		if (el && sameBadgeGeometry(primary.el, el)) {
			return `Shared component "${part.name ?? part.image}" duplicates "${badgeName}" with another tone/style: merge it into ${badgeName} as a style variant instead of inventing a new chip.`;
		}
	}
	return undefined;
}
