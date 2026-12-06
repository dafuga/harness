// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind, heldElements } from './oversizedParts';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';
import type { SharedPart } from './settleSharedParts.types';
import type { PlanSections, Review } from './splitPlanParts.types';
import { dropReviewPictures } from './syncPlanPictures';

const mistypedRef = /^(?:action|text|primaryaction|continue)button$|^status(?:filter)?chip$/i;
const mistypedName = /^(?:text\s*button|action\s*button|status\s*(?:filter\s*)?chip)$/i;
const segmentedEntry = /^segmented(?:control|choice)$/i;

function isSegmentedOption(el: RenderedItem): boolean {
	return controlKind(el) === 'button' || controlKind(el) === 'tab' || el.role === 'tab' || el.role === 'radio';
}

function visibleText(elements: Elements, el: RenderedItem): string {
	return heldElements(elements, [el.id]).map((item) => item.text.trim()).filter(Boolean).join(' ');
}

function directButtons(el: RenderedItem, elements: Elements): RenderedItem[] {
	return elements
		.filter((item) => item.parent === el.id && item.tag !== 'text')
		.sort((a, b) => a.rect.x - b.rect.x);
}

function isHorizontalRow(kids: RenderedItem[]): boolean {
	const top = kids[0].rect.y;
	for (let i = 0; i < kids.length; i++) {
		if (Math.abs(kids[i].rect.y - top) > 8 || kids[i].rect.height > 44) return false;
		if (i > 0) {
			const gap = kids[i].rect.x - (kids[i - 1].rect.x + kids[i - 1].rect.width);
			if (gap < -4 || gap > 12) return false;
		}
	}
	return true;
}

function hasActiveInactiveMix(kids: RenderedItem[]): boolean {
	const styles = new Set(kids.map((k) => `${k.painted ? 'p' : 'n'}:${k.style ?? ''}`));
	return styles.size >= 2;
}

function hasTrackStyle(el: RenderedItem, kids: RenderedItem[]): boolean {
	const semantic = el.role === 'tablist' || el.role === 'radiogroup';
	return el.painted || semantic || hasActiveInactiveMix(kids);
}

function fitsTightly(el: RenderedItem, kids: RenderedItem[]): boolean {
	const totalWidth = kids.reduce((sum, k) => sum + k.rect.width, 0);
	return el.rect.width <= totalWidth + kids.length * 16;
}

/** Pure: whether a container is a tight horizontal segmented-control track of 2-5 text option buttons. */
export function isSegmentedControlTrack(el: RenderedItem, elements: Elements): boolean {
	if (controlKind(el) || el.opaque || el.rect.height > 48) return false;
	const kids = directButtons(el, elements);
	if (kids.length < 2 || kids.length > 5) return false;
	const allTextBtns = kids.every((k) => isSegmentedOption(k) && Boolean(visibleText(elements, k)));
	return allTextBtns && isHorizontalRow(kids) && fitsTightly(el, kids) && hasTrackStyle(el, kids);
}

function sharedParentTrack(
	byId: Map<string, RenderedItem>,
	ids: string[],
	elements: Elements
): RenderedItem | undefined {
	const items = ids.map((id) => byId.get(id)).filter((e): e is RenderedItem => Boolean(e));
	if (items.length !== ids.length) return undefined;
	const parentId = items[0].parent;
	if (!parentId || parentId === '-' || !items.every((item) => item.parent === parentId))
		return undefined;
	const parent = byId.get(parentId);
	return parent && isSegmentedControlTrack(parent, elements) ? parent : undefined;
}

/** Pure: returns the segmented control track element for a part's element IDs, if it represents one. */
export function findSegmentedControlTrack(
	elements: Elements,
	ids: string[]
): RenderedItem | undefined {
	if (!ids.length) return undefined;
	const byId = new Map(elements.map((e) => [e.id, e]));
	if (ids.length === 1) {
		const el = byId.get(ids[0]);
		return el && isSegmentedControlTrack(el, elements) ? el : undefined;
	}
	return sharedParentTrack(byId, ids, elements);
}

/** Pure: element IDs of individual option buttons inside any segmented control track. */
export function segmentedControlOptionIds(elements: Elements): Set<string> {
	const ids = new Set<string>();
	for (const el of elements) {
		if (!isSegmentedControlTrack(el, elements)) continue;
		for (const kid of directButtons(el, elements)) ids.add(kid.id);
	}
	return ids;
}

function renameSharedPart(stages: PlanSections, review: Review, oldName: string, nextName: string) {
	if (oldName === nextName) return;
	const taken = new Set([
		...stages.main.sections.map((s) => s.name.toLowerCase()),
		...stages.shared.components.map((c) => c.name.toLowerCase()),
		...review.pictures.map((p) => p.name.toLowerCase())
	]);
	if (taken.has(nextName.toLowerCase())) return;
	for (const part of stages.shared.components) {
		if (part.name === oldName) part.name = nextName;
		part.usedBy = [...new Set(part.usedBy.map((u) => (u === oldName ? nextName : u)))];
	}
	for (const pic of review.pictures) if (pic.name === oldName) pic.name = nextName;
	for (const vis of review.visual) if (vis.name === oldName) vis.name = nextName;
}

function applySegmentedRole(
	part: SharedPart,
	track: RenderedItem,
	ctx: { elements: Elements; stages: PlanSections; review: Review; libHit?: SharedLibraryEntry }
) {
	const isMisTyped = mistypedRef.test(part.library) || mistypedName.test(part.name);
	if (!isMisTyped && part.library) return;
	const nextName = ctx.libHit ? ctx.libHit.name : 'SegmentedControl';
	renameSharedPart(ctx.stages, ctx.review, part.name, nextName);
	part.decision = ctx.libHit ? 'reuse' : 'new';
	part.library = ctx.libHit ? ctx.libHit.name : '';
	if (!/\bsegmented\b/i.test(part.description)) {
		const labels = directButtons(track, ctx.elements)
			.map((k) => visibleText(ctx.elements, k))
			.filter(Boolean);
		const choices = labels.length ? ` (${labels.join(' / ')})` : '';
		part.description = `Segmented control switching between options${choices}.`;
	}
}

function findDuplicateOptionParts(
	components: SharedPart[],
	byId: Map<string, RenderedItem>,
	vis: Map<string, string[]>,
	coveredTracks: Map<string, string>
): Set<string> {
	const dropped = new Set<string>();
	for (const part of components) {
		const ids = vis.get(part.name) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		if (el && isSegmentedOption(el) && coveredTracks.has(el.parent)) dropped.add(part.name);
	}
	return dropped;
}

/**
 * Pure: normalizes segmented controls mistakenly typed as TextButton/ActionButton and drops any
 * duplicate child option buttons planned separately inside those segmented controls.
 */
export function normalizeSegmentedControls(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	catalog: SharedLibraryEntry[]
): string[] {
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const libHit = catalog.find(
		(entry) => entry.roles.includes('segmented-control') || segmentedEntry.test(entry.name)
	);
	const coveredTracks = new Map<string, string>();
	for (const part of stages.shared.components) {
		const track = findSegmentedControlTrack(elements, vis.get(part.name) ?? []);
		if (!track) continue;
		applySegmentedRole(part, track, { elements, stages, review, libHit });
		coveredTracks.set(track.id, part.name);
	}
	if (!coveredTracks.size) return [];
	const byId = new Map(elements.map((e) => [e.id, e]));
	const dropped = findDuplicateOptionParts(stages.shared.components, byId, vis, coveredTracks);
	if (!dropped.size) return [];
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	return dropReviewPictures(review, dropped, 'shared');
}

function splitOptionFault(
	plan: CheckInput,
	byId: Map<string, RenderedItem>,
	vis: Map<string, string[]>,
	tracks: Map<string, string>
): string | undefined {
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		const owner = el && isSegmentedOption(el) ? tracks.get(el.parent) : undefined;
		if (owner) {
			return `Shared component "${part.name ?? part.image}" duplicates an option button inside segmented control "${owner}": keep the segmented control as one component.`;
		}
	}
	return undefined;
}

/** Pure: self-check fault when a segmented control is typed as TextButton or split into duplicate buttons. */
export function segmentedControlFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
): string | undefined {
	const tracks = new Map<string, string>();
	for (const part of plan.shared) {
		const track = findSegmentedControlTrack(elements, vis.get(part.image) ?? []);
		if (!track) continue;
		const name = part.name ?? part.image;
		if (mistypedRef.test(part.designMatch ?? '') || mistypedName.test(name)) {
			return `Shared component "${name}" is a segmented control mis-typed as "${part.designMatch ?? name}": plan it once as a segmented control, not a single button or chip.`;
		}
		tracks.set(track.id, name);
	}
	if (!tracks.size) return undefined;
	return splitOptionFault(plan, new Map(elements.map((e) => [e.id, e])), vis, tracks);
}
