// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { drawnAlike, likeSiblings } from './repeatedInstance';

const listNoun = /\b(list|lists|grid|collection|stack|rows|items|checklist|feed|table|group|menu)\b/i;
const singularTail =
	/\b(item|row|card|entry|cell|tile|tab|button|chip|badge|link|header|footer|title|label|icon|frame|bar|trigger|toggle)\s*$/i;

/** True when a part or design-library name denotes a list/collection container rather than one item. */
export function isListPartName(name: string | undefined | null): boolean {
	if (!name) return false;
	const spaced = name.replace(/([a-z])([A-Z])/g, '$1 $2');
	return listNoun.test(spaced) && !singularTail.test(spaced);
}

/** True when `ancestorId` is a strict DOM ancestor of `childId`. */
export function isStrictAncestor(elements: Elements, ancestorId: string, childId: string): boolean {
	if (ancestorId === childId) return false;
	const parent = new Map(elements.map((e) => [e.id, e.parent]));
	for (let up = parent.get(childId); up && up !== '-'; up = parent.get(up)) {
		if (up === ancestorId) return true;
	}
	return false;
}

/**
 * When `id` is one repeated child among like siblings, returns the full sibling set in document
 * order and its parent container if the parent holds only those repeated children.
 */
export function repeatedChildSet(
	elements: Elements,
	id: string
): { container?: RenderedItem; siblings: RenderedItem[] } | undefined {
	const picked = elements.find((e) => e.id === id);
	if (!picked) return undefined;
	const others = likeSiblings(elements, id);
	if (!others.length) return undefined;
	const set = new Set([id, ...others.map((e) => e.id)]);
	const siblings = elements.filter((e) => set.has(e.id));
	const parent = elements.find((e) => e.id === picked.parent);
	const pureContainer =
		parent && parent.parent !== '-'
			? elements.filter((e) => e.parent === parent.id).every((e) => set.has(e.id))
			: false;
	return { container: pureContainer ? parent : undefined, siblings };
}

/** True when `ids` cover a list/collection container or its joined repeated sibling set. */
export function isListContainerCrop(
	elements: Elements,
	name: string | undefined,
	ids: string[]
): boolean {
	if (!isListPartName(name) || !ids.length) return false;
	if (ids.length >= 2) {
		const picked = ids.map((id) => elements.find((e) => e.id === id));
		const parent = picked[0]?.parent;
		return Boolean(parent && parent !== '-' && picked.every((e) => e?.parent === parent));
	}
	const children = elements.filter((e) => e.parent === ids[0]);
	return children.length >= 2 && children.some((c) => likeSiblings(elements, c.id).length > 0);
}

/**
 * Finds another planned part that owns or duplicates the single repeated child `listId` (either an
 * ancestor container such as Project list, or a like sibling / identically drawn part such as Card frame).
 */
export function listSingleChildMatch(
	elements: Elements,
	listId: string,
	candidates: { name: string; ids: string[] }[]
): string | undefined {
	for (const other of candidates) {
		if (other.ids.includes(listId)) return other.name;
		if (other.ids.length !== 1) continue;
		const otherId = other.ids[0];
		if (isStrictAncestor(elements, otherId, listId)) return other.name;
		if (drawnAlike(elements, listId, otherId)) return other.name;
	}
	return undefined;
}

interface SheetPlan {
	main: { name?: string; image?: string }[];
	shared: { name?: string; image?: string; designMatch?: string | null }[];
}

interface VisualEntry {
	image?: string;
	elementIds?: string[];
}

type SheetDuplicateFinding = { category: 'duplicate-crop'; parts: string[]; reason: string };

async function readRunElementsAndVisual(
	run: string
): Promise<{ elements: Elements; visual: VisualEntry[] } | undefined> {
	const [elText, visText] = await Promise.all([
		readFile(join(run, 'elements.json'), 'utf8').catch(() => undefined),
		readFile(join(run, 'visual-review.json'), 'utf8').catch(() => undefined)
	]);
	if (!elText || !visText) return undefined;
	try {
		const elements = JSON.parse(elText);
		const visual = JSON.parse(visText);
		return Array.isArray(elements) && Array.isArray(visual) ? { elements, visual } : undefined;
	} catch {
		return undefined;
	}
}

function sheetListPartFinding(
	part: SheetPlan['shared'][number],
	vis: Map<string, string[]>,
	elements: Elements,
	candidates: { name: string; ids: string[] }[]
): SheetDuplicateFinding | undefined {
	const name = part.name ?? part.image ?? '';
	if (!isListPartName(name) && !isListPartName(part.designMatch)) return undefined;
	const ids = vis.get(part.image ?? '') ?? [];
	if (ids.length !== 1 || !likeSiblings(elements, ids[0]).length) return undefined;
	const match = listSingleChildMatch(
		elements,
		ids[0],
		candidates.filter((c) => c.name !== name)
	);
	if (!match) return undefined;
	return {
		category: 'duplicate-crop',
		parts: [name, match],
		reason: `${name} crops one repeated child instead of the list container, duplicating ${match}: pick the container with all its repeated children.`
	};
}

/** Deterministic parts-sheet findings when a shared list part crops one repeated child of another part. */
export async function listSingleChildSheetFindings(
	run: string,
	plan: SheetPlan | undefined
): Promise<SheetDuplicateFinding[]> {
	if (!plan) return [];
	const data = await readRunElementsAndVisual(run);
	if (!data) return [];
	const vis = new Map(data.visual.map((v) => [v.image ?? '', v.elementIds ?? []]));
	const candidates = [...plan.main.slice(1), ...plan.shared].map((p) => ({
		name: p.name ?? p.image ?? '',
		ids: vis.get(p.image ?? '') ?? []
	}));
	return plan.shared
		.map((part) => sheetListPartFinding(part, vis, data.elements, candidates))
		.filter((f): f is SheetDuplicateFinding => Boolean(f));
}
