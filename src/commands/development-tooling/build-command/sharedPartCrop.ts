// @harness-uid u_kw7hf3onif
import { rectUnion } from './designCropCandidates';
import { cropInside } from './designCropFacts';
import { isListContainerCrop, isListPartName, repeatedChildSet } from './listPartCrop';
import { controlKind } from './oversizedParts';
import { clearInstance, sameTree } from './repeatedInstance';
import type { Elements } from './designCropCandidates.types';
import type { PartCrop, PartPick, Size } from './sharedPartCrop.types';
/** Picked elements that lie apart must cover at least this share of the picture cut around them. */
export const leastFilled = 0.5;
/** The most of the artboard that the picture of one shared part may cover. */
export const mostOfBoard = 0.5;
const area = (box: Size) => box.width * box.height;
/**
 * The share of its picture that a part's picked elements cover when they lie apart: cut as separate
 * pieces, or joined from under different parents. Undefined for one element, and for a joined run of
 * siblings, which is one group such as a list and holds whatever lies between its ends.
 */
function spreadFill(elements: Elements, pick: PartPick): number | undefined {
	const picked = elements.filter((e) => pick.ids.includes(e.id));
	const apart = Boolean(pick.separate) || new Set(picked.map((e) => e.parent)).size > 1;
	if (picked.length < 2 || !apart) return undefined;
	const rects = picked.map((e) => e.rect);
	// An element lying inside another picked one covers nothing more; of two alike the first counts.
	const outer = rects.filter(
		(r, i) => !rects.some((o, j) => j !== i && cropInside(r, o) && !(cropInside(o, r) && i < j))
	);
	return outer.reduce((sum, r) => sum + area(r), 0) / area(rectUnion(rects));
}
/** Container/list names whose joined sibling pick must keep all items rather than collapsing to one control. */
const listContainerName = /\b(list|group|stack|rows|items|menu|section|checklist)\b/i;

function joinedSiblingList(elements: Elements, pick: PartPick): boolean {
	if (pick.separate || pick.ids.length < 2) return false;
	const items = pick.ids
		.map((id) => elements.find((e) => e.id === id))
		.filter((e): e is Elements[number] => Boolean(e));
	if (items.length !== pick.ids.length) return false;
	const parent = items[0].parent;
	if (!parent || parent === '-' || items.some((e) => e.parent !== parent)) return false;
	if (pick.name && listContainerName.test(pick.name)) return true;
	const stacked = items.every(
		(e, i) => i === 0 || e.rect.y >= items[i - 1].rect.y + items[i - 1].rect.height - 2
	);
	const composite = items.every((e) => elements.filter((c) => c.parent === e.id).length >= 2);
	return stacked && composite;
}
function sameControlPick(elements: Elements, ids: string[]) {
	if (ids.length < 2) return false;
	const first = elements.find((e) => e.id === ids[0]);
	return Boolean(
		first && controlKind(first) && ids.slice(1).every((id) => sameTree(elements, ids[0], id))
	);
}
function expandListPick(elements: Elements, pick: PartPick): string[] | undefined {
	if (!isListPartName(pick.name)) return undefined;
	if (pick.ids.length !== 1) return isListContainerCrop(elements, pick.name, pick.ids) ? pick.ids : undefined;
	const repeated = repeatedChildSet(elements, pick.ids[0]);
	if (!repeated) return undefined;
	return repeated.container ? [repeated.container.id] : repeated.siblings.map((e) => e.id);
}

/**
 * The elements a shared part is cut from. Separate pieces that leave most of their picture blank
 * are several instances of the part, not the pieces of one: the first picked element is kept alone.
 * One element that the design repeats is cut from the instance clearest of the frame around them.
 */
export function oneInstance(elements: Elements, pick: PartPick): string[] {
	const expanded = expandListPick(elements, pick);
	if (expanded) return expanded;
	const fill = pick.separate ? spreadFill(elements, pick) : undefined;
	const ids = fill !== undefined && fill < leastFilled ? pick.ids.slice(0, 1) : pick.ids;
	const single =
		ids.length === 1 || (!joinedSiblingList(elements, pick) && sameControlPick(elements, ids));
	return single ? [clearInstance(elements, ids[0])] : ids;
}
const dialogRoles = new Set(['dialog', 'alertdialog']);
/** True when a pick selects one modal dialog element, which may legitimately span over half the artboard. */
function isDialogSurface(elements: Elements, ids: string[]) {
	if (ids.length !== 1) return false;
	const el = elements.find((e) => e.id === ids[0]);
	return Boolean(el && (el.tag === 'dialog' || dialogRoles.has(el.role)));
}
/**
 * Why the picture of a shared part is refused: it is cut from elements lying apart that leave most
 * of it to other content, or it covers most of the artboard (except a single dialog surface element).
 * Neither shows one instance of the part.
 */
export function sharedCropFault(part: PartCrop, board: Size, elements: Elements) {
	const percent = (share: number) => Math.round(share * 100) + '%';
	const [share, fill] = [area(part) / area(board), spreadFill(elements, part)];
	const text = 'Shared part ' + part.name;
	if (isListPartName(part.name) && part.ids.length === 1 && repeatedChildSet(elements, part.ids[0])) {
		return text + ' crops one repeated child instead of its list container: pick the container with all its repeated children.';
	}
	if (fill !== undefined && fill < leastFilled) {
		const pieces = part.ids.length + ' elements lying apart that cover ' + percent(fill);
		return text + ' is cut from ' + pieces + ' of its picture: show one instance of it.';
	}
	if (
		share <= mostOfBoard ||
		isDialogSurface(elements, part.ids) ||
		isListContainerCrop(elements, part.name, part.ids)
	)
		return undefined;
	return text + ' covers ' + percent(share) + ' of the artboard: show one instance of it.';
}
/** Why a pick for a shared part is refused before any picture is cut, judged on the box it would be cut from. */
export function sharedPickFault(
	elements: Elements,
	pick: PartPick & { name: string },
	board: Size
) {
	const rects = elements.filter((e) => pick.ids.includes(e.id)).map((e) => e.rect);
	if (!rects.length) return undefined;
	return sharedCropFault({ ...pick, ...rectUnion(rects) }, board, elements);
}
