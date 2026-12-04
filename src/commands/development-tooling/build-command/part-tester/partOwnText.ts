// @harness-uid u_kw7hf3onif
import type { PartRows } from '../buildPartRows.types';
import type { RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

/** The texts a person reads in a render (a glyph alone is an icon), less the ones passed in. */
export const ownTexts = (sight: PageSight, passed: Set<string> = new Set()) =>
	sight.texts.filter((text) => /[\p{L}\p{N}]/u.test(text) && !passed.has(text));

/** How a failure names the texts a part shows by itself. */
export const ownTextSeen = (texts: string[]) =>
	`its own text ${texts.map((text) => `"${text}"`).join(', ')}`;

/**
 * A part cropped at an element whose crop shows no text; a frame is judged on its slot render,
 * and a reused component judged on its own rows shows its own example's text.
 */
export const showsNoText = (wanted: PartRows) =>
	Boolean(wanted.box) &&
	!wanted.own &&
	!wanted.rows.some((row) => row.kind === 'text') &&
	!wanted.slots?.some((slot) => slot.frame);

/**
 * Pure: a part whose crop shows no text draws none. With no text row nothing else judges what it
 * shows, and a caption it draws is one the part that composes it can neither change nor remove.
 */
export function noTextFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	const own = showsNoText(wanted) ? ownTexts(sight) : [];
	if (!own.length) return [];
	const expected =
		'no text: the crop shows none, so a label belongs to the part that composes this one';
	return [{ row: wanted.part, check: 'example', viewport, expected, seen: ownTextSeen(own) }];
}
