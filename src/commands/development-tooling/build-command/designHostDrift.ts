// @harness-uid u_kw7hf3onif
import type { DesignBox, DesignElement, MovedElement } from './buildPartRows.types';
import { flowDrift } from './designHostFlow';
import type { HostDriftRead, HostTextDrift, RenderHosts } from './designHostDrift.types';

/** Minimum width slack (px) for a run of text under another computer's fonts. */
export const hostTextSlack = 4;

/** Maximum width slack (px) for wide headings under another computer's fonts. */
export const hostTextMaxWidthSlack = 32;

/** Maximum height or vertical offset slack (px) for cross-OS font ascender/descender metrics. */
export const hostTextHeightSlack = 3;

const abs = Math.abs;
const widened = (was: DesignBox, now: DesignBox) => abs(now.width - was.width);
const textWidthSlack = (was: DesignBox) =>
	Math.min(hostTextMaxWidthSlack, Math.max(hostTextSlack, Math.ceil(was.width * 0.08)));

/** Text whose width, height and vertical position stay within cross-OS font-metric slack. */
const onlyGlyphs = (was: DesignBox, now: DesignBox) =>
	abs(now.y - was.y) <= hostTextHeightSlack &&
	abs(now.height - was.height) <= hostTextHeightSlack &&
	widened(was, now) <= textWidthSlack(was);

/** Two boxes share a horizontal row when their vertical spans overlap. */
const sameBand = (a: DesignBox, b: DesignBox) => a.y < b.y + b.height && b.y < a.y + a.height;

const bandWidthDrift = (target: DesignBox, glyphs: MovedElement[]) =>
	glyphs
		.filter(({ plan: other }) => sameBand(target, other))
		.reduce((sum, { plan: was, now }) => sum + widened(was, now!), 0);

const boxDelta = ({ plan: was, now }: MovedElement) => ({
	x: now!.x - was.x,
	y: now!.y - was.y,
	w: now!.width - was.width,
	h: now!.height - was.height
});

/** A child that kept its own size and translated identically with its drifted parent. */
function carriedByParent(
	item: MovedElement,
	parentId: string | undefined,
	held: Map<string, MovedElement>
): boolean {
	const parent = parentId ? held.get(parentId) : undefined;
	if (!parent || !item.now) return false;
	const own = boxDelta(item);
	const par = boxDelta(parent);
	return abs(own.w) <= 1 && abs(own.h) <= 1 && abs(own.x - par.x) <= 1 && abs(own.y - par.y) <= 1;
}

/** A shrink-to-fit wrapper whose move/resize is bounded by its drifted direct children. */
function wrappedAroundDrift(
	item: MovedElement,
	children: string[],
	held: Map<string, MovedElement>
): boolean {
	if (!item.now) return false;
	const drifted = children.map((id) => held.get(id)).filter((c): c is MovedElement => Boolean(c));
	if (!drifted.length) return false;
	const own = boxDelta(item);
	const deltas = drifted.map(boxDelta);
	const maxX = Math.max(...deltas.map((d) => abs(d.x)));
	const maxY = Math.max(...deltas.map((d) => abs(d.y)));
	const sumW = deltas.reduce((sum, d) => sum + abs(d.w), 0);
	const sumH = deltas.reduce((sum, d) => sum + abs(d.h), 0);
	return (
		abs(own.x) <= maxX &&
		abs(own.y) <= maxY &&
		abs(own.w) <= sumW &&
		abs(own.h) <= Math.min(sumH, hostTextHeightSlack)
	);
}

/** A flex-row sibling (like an input beside a label chip) yielding width to drifted text on its band. */
function flexSiblingOfDrift(
	item: MovedElement,
	texts: Set<string>,
	held: Map<string, MovedElement>
): boolean {
	if (!item.now || texts.has(item.id)) return false;
	const own = boxDelta(item);
	if (abs(own.y) > 1 || abs(own.h) > 1 || abs(own.x + own.w) > 1) return false;
	const textGlyphs = [...held.values()].filter((other) => other.now && texts.has(other.id));
	const drift = bandWidthDrift(item.plan, textGlyphs);
	return drift > 0 && abs(own.x) <= drift && abs(own.w) <= drift;
}

/** Propagate text drift to unchanged children carried by a drifted parent, text wrappers, and flex siblings. */
function propagateDrift(
	plan: DesignElement[],
	moved: MovedElement[],
	held: Map<string, MovedElement>
): void {
	const texts = new Set(plan.filter(({ text }) => text.trim()).map(({ id }) => id));
	const parentOf = new Map(plan.map(({ id, parent }) => [id, parent]));
	const childrenOf = new Map<string, string[]>();
	for (const { id, parent } of plan) {
		if (parent) childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), id]);
	}
	const follows = (item: MovedElement) =>
		carriedByParent(item, parentOf.get(item.id), held) ||
		wrappedAroundDrift(item, childrenOf.get(item.id) ?? [], held) ||
		flexSiblingOfDrift(item, texts, held);
	for (let added = true; added; ) {
		added = false;
		for (const item of moved) {
			if (!held.has(item.id) && follows(item)) {
				held.set(item.id, item);
				added = true;
			}
		}
	}
}

/**
 * Pure: the moved elements split into those that still refuse and host text drift. A plan
 * measured on this same computer keeps exact equality. Measured elsewhere, or where its record
 * does not say, an element with text whose height/y stays within 3px and width stays within
 * cross-OS font slack is drift, and may shift horizontally by no more than the text widened on
 * its overlapping row. Unchanged children carried by a drifted parent and shrink-to-fit wrappers
 * of drifted text follow; independent boxes, larger shifts or gone elements still refuse.
 */
export function hostTextDrift(
	plan: DesignElement[],
	moved: MovedElement[],
	hosts: RenderHosts
): HostTextDrift {
	if (hosts.plan === hosts.here) return { moved, drift: [] };
	const texts = new Set(plan.filter(({ text }) => text.trim()).map(({ id }) => id));
	const glyphs = moved.filter(
		({ id, plan: was, now }) => texts.has(id) && now && onlyGlyphs(was, now)
	);
	const held = new Map<string, MovedElement>();
	for (const item of glyphs) {
		if (abs(item.now!.x - item.plan.x) <= bandWidthDrift(item.plan, glyphs))
			held.set(item.id, item);
	}
	propagateDrift(plan, moved, held);
	for (const item of flowDrift(plan, moved)) held.set(item.id, item);
	return {
		moved: moved.filter(({ id }) => !held.has(id)),
		drift: moved.filter(({ id }) => held.has(id))
	};
}

/** Pure: the log line for the text drift a reading allowed. */
export const hostDriftWords = (read: HostDriftRead) =>
	`host text drift: ${read.ids.length} elements (${read.ids.join(', ')}) shifted within cross-OS font metrics on ${read.here} vs ${read.plan}, where the plan measured them; allowed, layout boxes still match.`;
