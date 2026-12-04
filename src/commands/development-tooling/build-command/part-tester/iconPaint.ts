// @harness-uid u_kw7hf3onif
import { iconColour, isIcon } from './partIcon';
import type { SeenIcon } from './partIcon.types';
import { colourParts, shownBox } from './partLook';
import { styleFacts } from './partStyle';
import type { StyleFacts } from './partStyle.types';

/* In-page functions, like partLook: what a built part shows of an icon beyond its outline. */

const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/**
 * The tile of a built icon: the nearest box under the part's root that paints a background or a
 * border and holds this icon alone, no other icon and no words. Its padding is left out: a tile
 * may centre its icon any way.
 */
export function iconTile(svg: Element, root: Element): StyleFacts | undefined {
	const own = tidy(svg.textContent);
	for (let el = svg.parentElement; el && el !== root && root.contains(el); el = el.parentElement) {
		const icons = [...el.querySelectorAll('svg')].filter(isIcon).length;
		if (icons > 1 || tidy(el.textContent) !== own) return undefined;
		const { width, height, background, border, radius } = styleFacts(el) ?? {};
		if (width === undefined || !shownBox(el)) continue;
		const drawn = { width, height, background, border, radius };
		return Object.fromEntries(Object.entries(drawn).filter(([, value]) => value !== undefined));
	}
	return undefined;
}

/** What the tester reads of a built icon beside its outline: its colour and its tile. */
export function iconPaint(svg: Element, root: Element): Pick<SeenIcon, 'colour' | 'tile'> {
	const [colour, tile] = [iconColour(svg, colourParts), iconTile(svg, root)];
	return { ...(colour ? { colour } : {}), ...(tile ? { tile } : {}) };
}
