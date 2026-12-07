// @harness-uid u_kw7hf3onif
import { rectUnion } from './designCropCandidates';
import type { CropRect, Elements, RenderedItem } from './designCropCandidates.types';
import { cropCuts, cropInside, wrapperFault } from './designCropFacts';
import type { Row } from './reviewDesignCrops.types';
import { sharedPickFault } from './sharedPartCrop';
import type { Size } from './sharedPartCrop.types';

const wrapperFrameName = /\b(card|frame|panel|box|shell|surface|container|wrapper)\b/i;
const dialogWrapperName = /\b(dialog|modal|drawer|sheet)\b/i;
const dialogRoles = new Set(['dialog', 'alertdialog']);

type SectionBox = { name: string; boxes: CropRect[] };
type WrapperCtx = { elements: Elements; board: Size; sections: SectionBox[] };

const splitCamel = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2');
export const isWrapperFrame = (name: string) => wrapperFrameName.test(splitCamel(name));
const isDialogWrapper = (name: string) => dialogWrapperName.test(splitCamel(name));
const isDialogElement = (el: RenderedItem) => el.tag === 'dialog' || dialogRoles.has(el.role);
const area = (r: CropRect) => r.width * r.height;

function holdsMultipleSections(el: RenderedItem, sections: SectionBox[]): boolean {
	if (sections.length < 2) return false;
	const areas = sections.map((s) => rectUnion(s.boxes));
	if (areas.some((a) => cropInside(a, el.rect) && cropInside(el.rect, a))) return false;
	const within = (a: CropRect, b: CropRect) => cropInside(a, b) && !cropInside(b, a);
	const regions = areas.filter((a) => !areas.some((other) => within(a, other)));
	const held = regions.filter((a) => cropInside(a, el.rect));
	return new Set(held.map((a) => JSON.stringify(a))).size >= 2;
}

function isValidContainer(
	{ elements, board, sections }: WrapperCtx,
	row: Row,
	el: RenderedItem | undefined
): el is RenderedItem {
	if (!el?.painted) return false;
	if (!elements.some((e) => e.parent === el.id)) return false;
	if (!isDialogWrapper(row.name) && isDialogElement(el)) return false;
	if (!isDialogWrapper(row.name) && holdsMultipleSections(el, sections)) return false;
	if (cropCuts(elements, [el.rect]).length) return false;
	if (wrapperFault(elements, row, [el.id], sections)) return false;
	return !sharedPickFault(elements, { name: row.name, ids: [el.id] }, board);
}

function ancestorsOf(elements: Elements, id: string): string[] {
	const parent = new Map(elements.map((e) => [e.id, e.parent]));
	const chain: string[] = [];
	for (let cur: string | undefined = id; cur && cur !== '-'; cur = parent.get(cur)) chain.push(cur);
	return chain;
}

function commonPaintedAncestor(elements: Elements, ids: string[]): RenderedItem | undefined {
	if (!ids.length) return undefined;
	const chains = ids.map((id) => ancestorsOf(elements, id));
	const sets = chains.slice(1).map((c) => new Set(c));
	const byId = new Map(elements.map((e) => [e.id, e]));
	const commonId = chains[0].find((id) => sets.every((s) => s.has(id)) && byId.get(id)?.painted);
	return commonId ? byId.get(commonId) : undefined;
}

function paintedDescendants(elements: Elements, rootId: string): RenderedItem[] {
	const inside = new Set([rootId]);
	const found: RenderedItem[] = [];
	for (const e of elements) {
		if (!inside.has(e.parent)) continue;
		inside.add(e.id);
		if (e.painted && elements.some((c) => c.parent === e.id)) found.push(e);
	}
	return found.sort((a, b) => area(b.rect) - area(a.rect));
}

function candidatesForTarget(elements: Elements, ids: string[]): RenderedItem[] {
	if (!ids.length) return [];
	const byId = new Map(elements.map((e) => [e.id, e]));
	if (ids.length === 1) {
		const el = byId.get(ids[0]);
		if (!el) return [];
		if (el.painted) return [el];
		const paintedAncestors = ancestorsOf(elements, el.parent)
			.map((id) => byId.get(id))
			.filter((e): e is RenderedItem => Boolean(e?.painted));
		return [...paintedDescendants(elements, el.id), ...paintedAncestors];
	}
	const ancestor = commonPaintedAncestor(elements, ids);
	return ancestor ? [ancestor] : [];
}

/**
 * Resolves a valid painted container element for a shared wrapper frame (e.g. Card frame) when
 * model selection was held or omitted, leaving it with no crop. Checks wrapped `usedBy` sections
 * first, then painted container children of a held wrapper pick, then cropped main sections.
 */
export function resolveWrapperFrameIds(
	ctx: WrapperCtx,
	row: Row,
	allRows: Row[],
	heldIds: string[]
): string[] | undefined {
	if (!row.file.startsWith('shared-') || !isWrapperFrame(row.name)) return undefined;
	const { elements } = ctx;
	if (isDialogWrapper(row.name)) {
		const dlg = elements.find((el) => isDialogElement(el) && isValidContainer(ctx, row, el));
		return dlg ? [dlg.id] : undefined;
	}
	const byId = new Map(elements.map((e) => [e.id, e]));
	const usedNames = new Set(row.usedBy ?? []);
	const usedTargets = allRows.filter((r) => r !== row && usedNames.has(r.name) && r.ids.length);
	const heldCandidates =
		heldIds.length === 1
			? elements.filter((e) => e.parent === heldIds[0] && e.painted)
			: heldIds.map((id) => byId.get(id)).filter((e): e is RenderedItem => Boolean(e?.painted));
	const mainTargets = allRows.filter((r) => r.file.startsWith('main-') && r.ids.length);
	const pool = [
		...usedTargets.flatMap((t) => candidatesForTarget(elements, t.ids)),
		...heldCandidates,
		...mainTargets.flatMap((t) => candidatesForTarget(elements, t.ids))
	];
	const match = pool.find((el) => isValidContainer(ctx, row, el));
	return match ? [match.id] : undefined;
}

/**
 * True when a shared wrapper frame is cropped to a single valid painted container wrapping one of
 * its `usedBy` sections, where interior section content is unavoidable and never an `extra` fault.
 */
export function isWrappedSectionContainer(
	elements: Elements,
	row: Row,
	allRows: Row[],
	board: Size
): boolean {
	if (!row.file.startsWith('shared-') || !isWrapperFrame(row.name) || row.ids.length !== 1)
		return false;
	const el = elements.find((e) => e.id === row.ids[0]);
	const sections = allRows
		.filter((r) => r.file.startsWith('main-') && r.ids.length)
		.map((r) => ({ name: r.name, boxes: r.boxes }));
	if (!isValidContainer({ elements, board, sections }, row, el)) return false;
	const usedNames = new Set(row.usedBy ?? []);
	const usedTargets = allRows.filter((r) => r !== row && usedNames.has(r.name) && r.ids.length);
	return usedTargets.some((t) =>
		candidatesForTarget(elements, t.ids).some((candidate) => candidate.id === el.id)
	);
}
