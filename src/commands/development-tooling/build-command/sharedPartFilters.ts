// @harness-uid u_kw7hf3onif
import type { Visual } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind, heldElements } from './oversizedParts';
import { matchSharedLibrary } from './sharedLibraryCatalog';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';
import type { PlanSections, Review } from './splitPlanParts.types';

const opaqueSectionPattern =
	/\b(?:remote|embedded)\b[\s\S]{0,60}\b(?:page|viewport|content|browser|frame|screen|webview)\b/i;

const mediaOrControlTag = new Set([
	'svg',
	'img',
	'canvas',
	'video',
	'iframe',
	'embed',
	'object',
	'input',
	'button',
	'select',
	'textarea',
	'progress',
	'meter'
]);

const canonicalButtonNames: Record<string, string> = {
	'button:close': 'Close button',
	'button:icon': 'Icon button',
	'button:action': 'Action button'
};

const closeButtonHint = /\b(close|dismiss)\b/i;

/** Pure: classifies a button control as close icon, general icon-only, or simple action button. */
export function buttonGroupKey(
	elements: Elements,
	el: RenderedItem
): 'button:close' | 'button:icon' | 'button:action' | undefined {
	if (controlKind(el) !== 'button') return undefined;
	const held = heldElements(elements, [el.id]);
	const textItems = held.filter((item) => Boolean(item.text.trim()));
	if (!textItems.length) {
		return closeButtonHint.test(`${el.label} ${el.text}`) ? 'button:close' : 'button:icon';
	}
	if (textItems.length > 1 || el.rect.height > 56) return undefined;
	return 'button:action';
}

function opaqueRootIds(
	elements: Elements,
	sections: { name?: string; description?: string }[],
	visual: Pick<Visual, 'name' | 'elementIds'>[]
): Set<string> {
	const roots = new Set(elements.filter((el) => el.opaque).map((el) => el.id));
	const vis = new Map(visual.map((v) => [v.name, v.elementIds ?? []]));
	for (const sec of sections) {
		const text = `${sec.name ?? ''} ${sec.description ?? ''}`;
		if (!sec.name || !opaqueSectionPattern.test(text)) continue;
		for (const id of vis.get(sec.name) ?? []) roots.add(id);
	}
	return roots;
}

/** Pure: element IDs lying strictly inside an opaque/remote embedded container. */
export function opaqueDescendantIds(
	elements: Elements,
	sections: { name?: string; description?: string }[] = [],
	visual: Pick<Visual, 'name' | 'elementIds'>[] = []
): Set<string> {
	const roots = opaqueRootIds(elements, sections, visual);
	if (!roots.size) return new Set();
	const inside = new Set<string>();
	for (const el of elements) {
		if (roots.has(el.parent) || inside.has(el.parent)) inside.add(el.id);
	}
	return inside;
}

/** Pure: hides DOM descendants inside opaque/remote containers when presenting inventory to models. */
export function collapseOpaqueElements(elements: Elements): Elements {
	const inside = opaqueDescendantIds(elements);
	if (!inside.size) return elements;
	return elements
		.filter((el) => !inside.has(el.id))
		.map((el) => (el.opaque ? { ...el, label: el.label || 'Opaque embedded content' } : el));
}

/** Pure: whether the picked elements are a plain text fragment (typography token, not a component). */
export function isPlainTextFragment(elements: Elements, ids: string[]): boolean {
	if (!ids.length) return false;
	const held = heldElements(elements, ids);
	if (!held.length) return false;
	for (const el of held) {
		if (el.painted || el.opaque || el.tag === 'a' || controlKind(el) || mediaOrControlTag.has(el.tag))
			return false;
	}
	return held.filter((el) => Boolean(el.text.trim())).length === 1;
}

function dropSharedNames(
	stages: PlanSections,
	review: Review,
	dropped: Set<string>,
	pageName: string
): string[] {
	if (!dropped.size) return [];
	const files = review.pictures.filter((p) => dropped.has(p.name)).map((p) => p.file);
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	review.pictures = review.pictures.filter((p) => !dropped.has(p.name));
	review.visual = review.visual.filter((v) => !dropped.has(v.name));
	for (const part of stages.shared.components) {
		const kept = part.usedBy.filter((u) => !dropped.has(u));
		part.usedBy = kept.length ? kept : [pageName];
	}
	return files;
}

/** Pure: drops shared parts that decompose inside an opaque/remote embedded container. */
export function dropOpaqueEmbeddedParts(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	pageName: string
): string[] {
	const inside = opaqueDescendantIds(elements, stages.main.sections, review.visual);
	if (!inside.size) return [];
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const dropped = new Set<string>();
	for (const part of stages.shared.components) {
		const ids = vis.get(part.name) ?? [];
		if (ids.some((id) => inside.has(id))) dropped.add(part.name);
	}
	return dropSharedNames(stages, review, dropped, pageName);
}

function applyPartRename(stages: PlanSections, review: Review, oldName: string, next: string) {
	for (const part of stages.shared.components) {
		if (part.name === oldName) part.name = next;
		part.usedBy = [...new Set(part.usedBy.map((u) => (u === oldName ? next : u)))];
	}
	for (const pic of review.pictures) if (pic.name === oldName) pic.name = next;
	for (const vis of review.visual) if (vis.name === oldName) vis.name = next;
}

/** Pure: renames a merged shared control when its original name matched a single button label. */
export function canonicalizeMergedButton(
	match: { part: { name: string }; el: RenderedItem; shape: string },
	stages: PlanSections,
	review: Review
): void {
	const next = canonicalButtonNames[match.shape];
	const label = (match.el.text || match.el.label).trim().toLowerCase();
	if (!next || !label || !match.part.name.toLowerCase().includes(label)) return;
	const taken = new Set([
		...stages.main.sections.map((s) => s.name.toLowerCase()),
		...stages.shared.components.map((c) => c.name.toLowerCase())
	]);
	if (match.part.name === next || taken.has(next.toLowerCase())) return;
	applyPartRename(stages, review, match.part.name, next);
}

/** Pure: drops plain text fragments proposed as shared components. */
export function dropPlainTextSharedParts(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	pageName: string
): string[] {
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const dropped = new Set<string>();
	for (const part of stages.shared.components) {
		const ids = vis.get(part.name) ?? [];
		if (isPlainTextFragment(elements, ids)) dropped.add(part.name);
	}
	return dropSharedNames(stages, review, dropped, pageName);
}

/** Pure: deterministically matches shared parts against the shared library catalog. */
export function applySharedLibraryMatches(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	catalog: SharedLibraryEntry[]
): void {
	if (!catalog.length) return;
	const byId = new Map(elements.map((e) => [e.id, e]));
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	for (const part of stages.shared.components) {
		if (part.decision !== 'new' && part.library) continue;
		const ids = vis.get(part.name) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		const match = matchSharedLibrary(part, el, elements, catalog);
		if (!match) continue;
		part.decision = match.decision;
		part.library = match.library;
	}
}
