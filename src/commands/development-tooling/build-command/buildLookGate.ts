// @harness-uid u_kw7hf3onif
import { missingTokenBlock } from './buildColourTokens';
import { noCropBlock } from './buildPartCrops';
import { movedWords } from './buildPartLooks';
import type { BuildRows } from './buildPartRows.types';

const shownParts = 8;

/**
 * Pure: why no part of a build may start, or nothing when every look was read. A part whose
 * design look was not read cannot be shown to match its design, so no worker is paid to build
 * it: the refusal names those parts, the first moved element with both of its boxes, and the cure.
 */
export function unreadLookBlock(
	rows: Pick<BuildRows, 'parts' | 'look' | 'moved'>,
	page: string
): string | undefined {
	const cure = `Re-plan the page (harness plan page ${page}) and build again.`;
	if (rows.look) {
		const why = rows.look.replace(/[.\s]+$/, '');
		return `The design's look could not be read for any part of ${page}: ${why}. No part can be judged against the design, so no part work was started. ${cure}`;
	}
	const unread = rows.parts.filter((part) => part.unread);
	if (!unread.length) return undefined;
	const names = unread.slice(0, shownParts).map((part) => part.part);
	const more = unread.length > shownParts ? `, and ${unread.length - shownParts} more` : '';
	const moved = rows.moved ?? [];
	const first = moved[0] ? movedWords(moved[0]) : unread[0].unread!.why;
	const also =
		moved.length > 1 ? `, and ${moved.length - 1} more of the plan's elements moved` : '';
	return `The design's look could not be read for ${unread.length} of ${rows.parts.length} parts of ${page} (${names.join(', ')}${more}): ${first}${also}. These parts cannot be judged against the design, so no part work was started. ${cure}`;
}

/**
 * Pure: the one refusal of the contract stage, before rows are fixed or a worker is paid: a look
 * that was not read, a colour no theme token has, or a part without its design picture.
 */
export const contractBlock = (rows: Pick<BuildRows, 'parts' | 'look' | 'moved'>, page: string) =>
	unreadLookBlock(rows, page) ?? missingTokenBlock(rows, page) ?? noCropBlock(rows, page);
