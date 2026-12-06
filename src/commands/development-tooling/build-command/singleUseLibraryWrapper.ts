// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind, heldElements } from './oversizedParts';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';
import type { PlannedSharedLike } from './singleUseLibraryWrapper.types';
import type { PlanSections, Review } from './splitPlanParts.types';

const cardWrapperName = /\b(card|frame|panel|box|surface|container|wrapper)\b/i;
const cardFrameEntryName = /^(?:content)?cardframe$/i;
const interactiveOrMediaTag = new Set([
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
	'meter',
	'a'
]);

function libraryNameOf(part: PlannedSharedLike): string | undefined {
	const name = (part.library ?? part.designMatch ?? '').trim();
	return part.decision !== 'new' && name ? name : undefined;
}

function cardFrameNameIn(
	catalog: SharedLibraryEntry[],
	plannedShared: PlannedSharedLike[]
): string | undefined {
	const fromCatalog = catalog.find(
		(entry) => entry.roles.includes('card-frame') || cardFrameEntryName.test(entry.name)
	);
	if (fromCatalog) return fromCatalog.name;
	for (const part of plannedShared) {
		const lib = libraryNameOf(part);
		if (lib && cardFrameEntryName.test(lib)) return lib;
	}
	return undefined;
}

function isPlainDescendant(item: RenderedItem): boolean {
	return (
		!item.painted && !item.opaque && !interactiveOrMediaTag.has(item.tag) && !controlKind(item)
	);
}

function isSingleValueCardElement(partName: string, el: RenderedItem, elements: Elements): boolean {
	if (!el.painted || el.opaque || controlKind(el)) return false;
	if (el.rect.height <= 36 && el.rect.width <= 220) return false;
	if (el.rect.width < 120 || el.rect.height < 40) return false;
	if (!cardWrapperName.test(partName)) return false;
	const held = heldElements(elements, [el.id]);
	if (held.some((item) => item.id !== el.id && !isPlainDescendant(item))) return false;
	const textCount = held.filter((item) => Boolean(item.text.trim())).length;
	return textCount === 1;
}

function wrappedInnerLibrary(
	partName: string,
	plannedShared: PlannedSharedLike[]
): string | undefined {
	const children = plannedShared.filter(
		(c) => c.name !== partName && Boolean(c.usedBy?.includes(partName))
	);
	if (children.length !== 1) return undefined;
	return libraryNameOf(children[0]);
}

function isSingleUseNewPart(part: PlannedSharedLike, mainNames: Set<string>): boolean {
	if (part.decision !== 'new') return false;
	const usedBy = part.usedBy ?? [];
	if (usedBy.length !== 1 || !mainNames.has(usedBy[0])) return false;
	return !part.sizeVariants?.length && !part.styleVariants?.length;
}

function wrappedLibraryName(
	part: PlannedSharedLike,
	ctx: {
		elements: Elements;
		el: RenderedItem | undefined;
		catalog: SharedLibraryEntry[];
		plannedShared: PlannedSharedLike[];
		mainNames: Set<string>;
	}
): string | undefined {
	if (!isSingleUseNewPart(part, ctx.mainNames)) return undefined;
	const partName = part.name ?? part.image ?? '';
	const innerLib = wrappedInnerLibrary(partName, ctx.plannedShared);
	if (innerLib) return innerLib;
	if (!ctx.el || !isSingleValueCardElement(partName, ctx.el, ctx.elements)) return undefined;
	return cardFrameNameIn(ctx.catalog, ctx.plannedShared);
}

function transferUsedBy(
	target: { name: string; usedBy: string[] },
	wrapperName: string,
	owner: string
) {
	const replaced = target.usedBy.map((u) => (u === wrapperName ? owner : u));
	if (!replaced.includes(owner)) replaced.push(owner);
	target.usedBy = [...new Set(replaced.filter((u) => u !== target.name))];
}

function renameSharedPart(stages: PlanSections, review: Review, oldName: string, nextName: string) {
	const taken = new Set([
		...stages.main.sections.map((s) => s.name.toLowerCase()),
		...stages.shared.components.map((c) => c.name.toLowerCase())
	]);
	if (oldName === nextName || taken.has(nextName.toLowerCase())) return;
	for (const part of stages.shared.components) {
		if (part.name === oldName) part.name = nextName;
		part.usedBy = [...new Set(part.usedBy.map((u) => (u === oldName ? nextName : u)))];
	}
	for (const pic of review.pictures) if (pic.name === oldName) pic.name = nextName;
	for (const vis of review.visual) if (vis.name === oldName) vis.name = nextName;
}

/**
 * Pure: collapses single-use NEW shared components that only wrap a library part (e.g. a card
 * wrapping one value around CardFrame) into their owning main section using the library part directly.
 */
export function collapseSingleUseLibraryWrappers(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	ctx: { pageName: string; catalog: SharedLibraryEntry[] }
): string[] {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const vis = new Map(review.visual.map((v) => [v.name, v.elementIds ?? []]));
	const mainNames = new Set([ctx.pageName, ...stages.main.sections.map((s) => s.name)]);
	const dropped = new Set<string>();
	for (const part of stages.shared.components) {
		const ids = vis.get(part.name) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		const libName = wrappedLibraryName(part, {
			elements,
			el,
			catalog: ctx.catalog,
			plannedShared: stages.shared.components,
			mainNames
		});
		if (!libName) continue;
		const owner = part.usedBy[0];
		const existing = stages.shared.components.find(
			(c) => c.name !== part.name && !dropped.has(c.name) && libraryNameOf(c) === libName
		);
		if (existing) {
			transferUsedBy(existing, part.name, owner);
			dropped.add(part.name);
		} else {
			part.decision = 'reuse';
			part.library = libName;
			renameSharedPart(stages, review, part.name, libName);
		}
	}
	if (!dropped.size) return [];
	const files = review.pictures.filter((p) => dropped.has(p.name)).map((p) => p.file);
	stages.shared.components = stages.shared.components.filter((p) => !dropped.has(p.name));
	review.pictures = review.pictures.filter((p) => !dropped.has(p.name));
	review.visual = review.visual.filter((v) => !dropped.has(v.name));
	return files;
}

/** Pure: self-check fault when a plan retains a single-use NEW wrapper around a library part. */
export function singleUseLibraryWrapperFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
): string | undefined {
	const byId = new Map(elements.map((e) => [e.id, e]));
	const mainNames = new Set(plan.main.map((m) => m.name ?? m.image).filter(Boolean));
	const catalog = plan.sharedLibrary ?? [];
	for (const part of plan.shared) {
		const ids = vis.get(part.image) ?? [];
		const el = ids.length === 1 ? byId.get(ids[0]) : undefined;
		const libName = wrappedLibraryName(part, {
			elements,
			el,
			catalog,
			plannedShared: plan.shared,
			mainNames
		});
		if (libName) {
			const owner = part.usedBy?.[0] ?? 'main section';
			return `Shared component "${part.name ?? part.image}" is a single-use wrapper around library part ${libName}: collapse it into "${owner}" using ${libName} directly.`;
		}
	}
	return undefined;
}
