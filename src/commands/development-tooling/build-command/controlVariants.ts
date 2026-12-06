// @harness-uid u_kw7hf3onif
import type { VariantScan } from './controlVariants.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { elementsOutsideLayouts } from './designPlanStages';
import type { PlannedLayout } from './layoutParts.types';
import { controlKind, heldElements } from './oversizedParts';
import { sameSize, treeReader } from './repeatedInstance';
import type { SharedPart, SizeVariant } from './settleSharedParts.types';
import type { PlanSections, Review } from './splitPlanParts.types';

const unique = (items: string[]) => [...new Set(items)];
const sizeBox = ({ width, height }: SizeVariant) => ({ rect: { x: 0, y: 0, width, height } });

function addSizeVariant(
	part: SharedPart,
	primary: RenderedItem,
	el: RenderedItem,
	usedBy: string[]
) {
	if (sameSize(primary, el)) return;
	const variants = (part.sizeVariants ??= []);
	const existing = variants.find((v) => sameSize(sizeBox(v), el));
	if (existing) {
		existing.usedBy = unique([...existing.usedBy, ...usedBy]);
		return;
	}
	const { width, height } = el.rect;
	variants.push({
		size: `${width}x${height}`,
		width,
		height,
		elementId: el.id,
		usedBy: unique(usedBy)
	});
}

function controlOf(byId: Map<string, RenderedItem>, visual: Map<string, string[]>, name: string) {
	const ids = visual.get(name);
	if (ids?.length !== 1) return undefined;
	const el = byId.get(ids[0]);
	return el && controlKind(el) ? el : undefined;
}

function dropMerged(stages: PlanSections, review: Review, dropped: Set<string>): string[] {
	if (!dropped.size) return [];
	const files = review.pictures.filter((p) => dropped.has(p.name)).map((p) => p.file);
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	review.pictures = review.pictures.filter((p) => !dropped.has(p.name));
	review.visual = review.visual.filter((v) => !dropped.has(v.name));
	return files;
}

/**
 * Pure: merges proposed shared controls that hold the same element tree at different sizes into
 * one shared part, named once, keeping any library match and recording the other size(s) as
 * variants. Returns the picture file names of the merged twins to remove from disk.
 */
export function mergeControlVariants(elements: Elements, stages: PlanSections, review: Review) {
	const tree = treeReader(elements);
	const byId = new Map(elements.map((e) => [e.id, e]));
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const kept: { part: SharedPart; el: RenderedItem; shape: string }[] = [];
	const dropped = new Set<string>();
	for (const part of stages.shared.components) {
		const el = controlOf(byId, visual, part.name);
		if (!el) continue;
		const shape = tree(el);
		const match = kept.find((k) => k.shape === shape && !sameSize(k.el, el));
		if (!match) {
			kept.push({ part, el, shape });
			continue;
		}
		if (!match.part.library && part.library) {
			match.part.decision = part.decision;
			match.part.library = part.library;
		}
		match.part.usedBy = unique([...match.part.usedBy, ...part.usedBy]);
		addSizeVariant(match.part, match.el, el, part.usedBy);
		dropped.add(part.name);
	}
	return dropMerged(stages, review, dropped);
}

function heldByPart(elements: Elements, stages: PlanSections, review: Review) {
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const parts = [...stages.shared.components, ...stages.main.sections];
	return parts
		.map((p) => ({
			name: p.name,
			held: new Set(heldElements(elements, visual.get(p.name) ?? []).map((e) => e.id))
		}))
		.sort((a, b) => a.held.size - b.held.size);
}

function recordVariantsFor(part: SharedPart, primary: RenderedItem, scan: VariantScan) {
	const shape = scan.tree(primary);
	for (const el of scan.pageElements) {
		if (el.id === primary.id || scan.tree(el) !== shape || sameSize(primary, el)) continue;
		const owner =
			scan.owners.find((o) => o.name !== part.name && o.held.has(el.id))?.name ?? scan.pageName;
		addSizeVariant(part, primary, el, [owner]);
		if (!part.usedBy.includes(owner)) part.usedBy.push(owner);
	}
}

/**
 * Pure: records size variants on each single-element shared control when the design draws the
 * same element tree at other sizes outside shared layout components, adding any new owning section.
 */
export function attachControlSizeVariants(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	at: { pageName: string; layouts?: PlannedLayout[] }
) {
	const pageElements = elementsOutsideLayouts(elements, at.layouts ?? []);
	const byId = new Map(pageElements.map((e) => [e.id, e]));
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const scan: VariantScan = {
		pageElements,
		tree: treeReader(pageElements),
		owners: heldByPart(pageElements, stages, review),
		pageName: at.pageName
	};
	for (const part of stages.shared.components) {
		const primary = controlOf(byId, visual, part.name);
		if (primary) recordVariantsFor(part, primary, scan);
	}
}
