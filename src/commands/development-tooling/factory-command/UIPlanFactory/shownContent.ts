import type { Locator } from '@playwright/test';
import type { DrawnContent, ShownContent } from './shownContent.types';
import {
	markUnseen,
	readGroups,
	readPictures,
	readStates,
	readTexts,
	readValues,
	unmarkUnseen
} from './shownContentDom';

/** Everything a person sees in one drawn part, in the prototype and in the app alike. */
export async function readDrawn(part: Locator): Promise<DrawnContent> {
	await part.evaluate(markUnseen);
	const texts = await part.evaluate(readTexts);
	const { pictures, icons } = await part.evaluate(readPictures);
	const groups = await part.evaluate(readGroups);
	const values = await part.evaluate(readValues);
	const states = await part.evaluate(readStates);
	await part.evaluate(unmarkUnseen);
	return { texts, pictures, icons, groups, values, states };
}

/** Counts only rows that carry data: a group of fixed labels or bare icons is no list. */
export function shownContent(drawn: DrawnContent, fixedTexts: string[]): ShownContent {
	const { groups, ...rest } = drawn;
	const fixed = new Set(fixedTexts);
	const lists = groups.filter((rows) => rows.every((text) => text && !fixed.has(text)));
	return { ...rest, counts: lists.map((rows) => ({ name: 'rows', count: rows.length })) };
}
