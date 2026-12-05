// @harness-uid u_kw7hf3onif
import type { DesignBox, DesignElement, MovedElement } from './buildPartRows.types';
import type { HostDriftRead, HostTextDrift, RenderHosts } from './designHostDrift.types';

/** The widest a run of text may draw wider or narrower under another computer's fonts. */
export const hostTextSlack = 4;

const widened = (was: DesignBox, now: DesignBox) => Math.abs(now.width - was.width);

/** Same line, same height, a width within the slack: only the glyphs drew another size. */
const onlyGlyphs = (was: DesignBox, now: DesignBox) =>
	now.y === was.y && now.height === was.height && widened(was, now) <= hostTextSlack;

/**
 * Pure: the moved elements split into those that still refuse and host text drift. A plan
 * measured on this same computer keeps exact equality. Measured elsewhere, or where its record
 * does not say, an element with text whose box keeps its line and height and draws at most 4px
 * wider or narrower is drift, and so may shift along its line by no more than the text drawn
 * wider or narrower on that line. A box without text, a height, a line or a gone element refuses.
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
	const lines = new Map<number, number>();
	for (const { plan: was, now } of glyphs)
		lines.set(was.y, (lines.get(was.y) ?? 0) + widened(was, now!));
	const held = new Set(
		glyphs
			.filter(({ plan: was, now }) => Math.abs(now!.x - was.x) <= lines.get(was.y)!)
			.map(({ id }) => id)
	);
	return {
		moved: moved.filter(({ id }) => !held.has(id)),
		drift: moved.filter(({ id }) => held.has(id))
	};
}

/** Pure: the log line for the text drift a reading allowed. */
export const hostDriftWords = (read: HostDriftRead) =>
	`host text drift: ${read.ids.length} text elements (${read.ids.join(', ')}) draw up to ${hostTextSlack}px wider or narrower on ${read.here} than on ${read.plan}, where the plan measured them; allowed, boxes and heights still match.`;
