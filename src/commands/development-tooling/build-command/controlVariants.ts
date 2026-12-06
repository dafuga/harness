// @harness-uid u_kw7hf3onif
import type { VariantScan } from './controlVariants.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { elementsOutsideLayouts } from './designPlanStages';
import type { PlannedLayout } from './layoutParts.types';
import { controlKind, heldElements } from './oversizedParts';
import type { ChildNeed } from './oversizedParts.types';
import { sameSize, treeReader } from './repeatedInstance';
import { sameRowStateVariant } from './rowStateVariants';
import { segmentedControlOptionIds } from './segmentedControlRole';
import type { SharedPart, SizeVariant } from './settleSharedParts.types';
import { buttonGroupKey, canonicalizeMergedButton, opaqueDescendantIds } from './sharedPartFilters';
import type { PlanSections, Review } from './splitPlanParts.types';
import { dropReviewPictures } from './syncPlanPictures';

const unique = (items: string[]) => [...new Set(items)];
const sizeBox = ({ width, height }: SizeVariant) => ({ rect: { x: 0, y: 0, width, height } });
function styleOf(el: RenderedItem) {
	if (el.style) return el.style;
	return el.painted ? 'painted' : 'plain';
}
const selectHint = /\b(select|dropdown|picker|combobox)\b/i;
function partControlShape(part: SharedPart, el: RenderedItem, shapeOf: (item: RenderedItem) => string) {
	if (selectHint.test(`${part.name} ${part.library}`)) return 'select';
	return shapeOf(el);
}

function shapeReader(elements: Elements) {
	const raw = treeReader(elements);
	return (el: RenderedItem) => buttonGroupKey(elements, el) ?? raw(el);
}

function noteMappedControl(part: SharedPart, el: RenderedItem) {
	const label = (el.text || el.label).trim();
	if (!label || part.description.toLowerCase().includes(label.toLowerCase())) return;
	const sep = part.description.endsWith('.') ? ' ' : '. ';
	part.description = `${part.description}${sep}Also covers "${label}".`;
}

function addSizeVariant(part: SharedPart, primary: RenderedItem, el: RenderedItem, usedBy: string[]) {
	if (sameSize(primary, el)) return;
	const variants = (part.sizeVariants ??= []);
	const existing = variants.find((v) => sameSize(sizeBox(v), el));
	if (existing) { existing.usedBy = unique([...existing.usedBy, ...usedBy]); return; }
	const { width, height } = el.rect;
	variants.push({ size: `${width}x${height}`, width, height, elementId: el.id, usedBy: unique(usedBy) });
}
function addStyleVariant(part: SharedPart, primary: RenderedItem, el: RenderedItem, usedBy: string[]) {
	const next = styleOf(el);
	if (styleOf(primary) === next) return;
	const variants = (part.styleVariants ??= []);
	const existing = variants.find((v) => v.style === next);
	if (existing) { existing.usedBy = unique([...existing.usedBy, ...usedBy]); return; }
	const label = (el.text || el.label).trim();
	variants.push({ style: next, ...(label ? { label } : {}), elementId: el.id, usedBy: unique(usedBy) });
}

function controlOf(byId: Map<string, RenderedItem>, visual: Map<string, string[]>, name: string) {
	const ids = visual.get(name);
	if (ids?.length !== 1) return undefined;
	const el = byId.get(ids[0]);
	return el && controlKind(el) ? el : undefined;
}

function dropMerged(stages: PlanSections, review: Review, dropped: Set<string>): string[] {
	if (!dropped.size) return [];
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	return dropReviewPictures(review, dropped, 'shared');
}

/**
 * Pure: merges proposed shared controls that share a control group (icon buttons, action buttons,
 * or same element tree at different sizes/styles) into one shared part with variants.
 */
export function mergeControlVariants(elements: Elements, stages: PlanSections, review: Review) {
	const shapeOf = shapeReader(elements);
	const byId = new Map(elements.map((e) => [e.id, e]));
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const kept: { part: SharedPart; el: RenderedItem; shape: string }[] = [];
	const dropped = new Set<string>();
	for (const part of stages.shared.components) {
		const el = controlOf(byId, visual, part.name);
		if (!el) continue;
		const shape = partControlShape(part, el, shapeOf);
		const isBtn = shape === 'button:icon' || shape === 'button:action' || shape === 'button:close';
		const match = kept.find(
			(k) =>
				(k.shape === shape && (isBtn || !sameSize(k.el, el) || styleOf(k.el) !== styleOf(el))) ||
				sameRowStateVariant(k.el, el)
		);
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
		addStyleVariant(match.part, match.el, el, part.usedBy);
		noteMappedControl(match.part, el);
		canonicalizeMergedButton(match, stages, review);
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

function recordVariantsFor(part: SharedPart, primary: RenderedItem, scan: VariantScan, skip: Set<string>) {
	const shape = partControlShape(part, primary, scan.tree);
	for (const el of scan.pageElements) {
		if (el.id === primary.id || skip.has(el.id)) continue;
		if (scan.tree(el) !== shape && !sameRowStateVariant(primary, el)) continue;
		const owner = scan.owners.find((o) => o.name !== part.name && o.held.has(el.id))?.name ?? scan.pageName;
		noteMappedControl(part, el);
		if (!part.usedBy.includes(owner)) part.usedBy.push(owner);
		if (!sameSize(primary, el)) addSizeVariant(part, primary, el, [owner]);
		addStyleVariant(part, primary, el, [owner]);
	}
}

function dialogHeaderControls(elements: Elements, layouts: PlannedLayout[]): Set<string> {
	if (!layouts.some((l) => l.layoutRole === 'dialog-frame')) return new Set();
	const inHeader = new Set(layouts.filter((l) => l.artboardIndex === 0 && l.layoutRole === 'page-header').map((l) => l.elementId));
	if (!inHeader.size) return new Set();
	for (const el of elements) if (inHeader.has(el.parent)) inHeader.add(el.id);
	const keep = new Set(elements.filter((el) => inHeader.has(el.id) && Boolean(controlKind(el))).map((el) => el.id));
	for (const el of elements) if (keep.has(el.parent)) keep.add(el.id);
	return keep;
}
function activePageElements(elements: Elements, stages: PlanSections, review: Review, layouts?: PlannedLayout[]) {
	const opaque = opaqueDescendantIds(elements, stages.main.sections, review.visual);
	const outside = new Set(elementsOutsideLayouts(elements, layouts ?? []).map((e) => e.id));
	const keepDialog = dialogHeaderControls(elements, layouts ?? []);
	return elements.filter((e) => !opaque.has(e.id) && (outside.has(e.id) || keepDialog.has(e.id)));
}

/**
 * Pure: records size and style variants on each single-element shared control across active page
 * elements outside shared layouts and opaque embedded viewports.
 */
export function attachControlSizeVariants(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	at: { pageName: string; layouts?: PlannedLayout[] }
) {
	const pageElements = activePageElements(elements, stages, review, at.layouts);
	const byId = new Map(pageElements.map((e) => [e.id, e]));
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const scan: VariantScan = {
		pageElements,
		tree: shapeReader(pageElements),
		owners: heldByPart(pageElements, stages, review),
		pageName: at.pageName
	};
	const segOptions = segmentedControlOptionIds(pageElements);
	for (const part of stages.shared.components) {
		const primary = controlOf(byId, visual, part.name);
		if (primary) recordVariantsFor(part, primary, scan, segOptions);
	}
}

function insideAnotherControl(byId: Map<string, RenderedItem>, el: RenderedItem): boolean {
	for (let up = byId.get(el.parent); up; up = byId.get(up.parent))
		if (controlKind(up)) return true;
	return false;
}

/**
 * Pure: finds visible controls outside shared layouts and opaque containers not yet covered by any
 * planned shared control, grouped by control signature so each kind is cut once.
 */
export function unmappedControlNeeds(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	at: { pageName: string; layouts?: PlannedLayout[] }
): { parent: string; need: ChildNeed }[] {
	const pageElements = activePageElements(elements, stages, review, at.layouts);
	const byId = new Map(pageElements.map((e) => [e.id, e]));
	const visual = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const shapeOf = shapeReader(pageElements);
	const covered = new Set<string>();
	const coveredEls: RenderedItem[] = [];
	for (const part of stages.shared.components) {
		const el = controlOf(byId, visual, part.name);
		if (el) { covered.add(shapeOf(el)); coveredEls.push(el); }
	}
	const segOptions = segmentedControlOptionIds(pageElements);
	const grouped = new Map<string, ChildNeed>();
	for (const el of pageElements) {
		const kind = controlKind(el);
		if (!kind || segOptions.has(el.id) || insideAnotherControl(byId, el)) continue;
		const shape = shapeOf(el);
		if (covered.has(shape) || coveredEls.some((c) => sameRowStateVariant(c, el))) continue;
		const entry = grouped.get(shape) ?? { kind, instances: [] };
		entry.instances.push(el.id);
		grouped.set(shape, entry);
	}
	const owners = heldByPart(pageElements, stages, review);
	return [...grouped.values()].map((need) => ({
		parent: owners.find((o) => o.held.has(need.instances[0]))?.name ?? at.pageName,
		need
	}));
}
