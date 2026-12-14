// @harness-uid u_mwuga6hvqp
import {
	trackerPersonalName,
	trackerReminderName
} from '../../../../../../src/utils/projects-sessions/trackerReminderName';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import type { HiddenNames, QuoteTest } from './hiddenGuard.types';

const shortId = 6;

/** @pure Lower-case words without punctuation, so a quote matches however it is written. */
export function wordsOf(text: string): string[] {
	const lower = text.toLowerCase();
	// Plain text is much the most, and the simple pattern is several times faster on it.
	return lower.match(/^[\0-\x7f]*$/.test(lower) ? /[a-z0-9]+/g : /[\p{L}\p{N}]+/gu) ?? [];
}

/** Names are found by their first two words: many share only the first. */
const startOf = (words: string[], at: number) => `${words[at]} ${words[at + 1] ?? ''}`;

/** A short single word would match ordinary text. */
function tellsApart(words: string[], least: number): boolean {
	return words.join(' ').length >= least;
}

/**
 * @pure What can name these items in other text: their ids, also shortened to six characters, and
 * their titles, with and without a reminder label. Titles that a shown item has too are public.
 */
export function hiddenNames(
	hidden: TrackerItemRecord[],
	shown: TrackerItemRecord[],
	least: (item: TrackerItemRecord) => number
): HiddenNames {
	const open = new Set(shown.map((item) => wordsOf(item.title).join(' ')));
	const titles = new Map<string, string[][]>();
	const seen = new Set<string>(['reminder', 'untitled']);
	for (const item of hidden) {
		const { title } = item;
		for (const name of [title, trackerReminderName(title), trackerPersonalName(title)]) {
			const words = wordsOf(name);
			const key = words.join(' ');
			if (seen.has(key) || open.has(key) || !tellsApart(words, least(item))) continue;
			seen.add(key);
			const start = startOf(words, 0);
			titles.set(start, [...(titles.get(start) ?? []), words]);
		}
	}
	return { ids: hidden.map((item) => item.id.toLowerCase()), titles };
}

/** @pure A test for text that names one of these items. */
export function quotes({ ids, titles }: HiddenNames): QuoteTest {
	const byStart = Map.groupBy(ids, (id) => id.slice(0, shortId));
	const namesId = (word: string) =>
		word.length >= shortId &&
		(byStart.get(word.slice(0, shortId)) ?? []).some((id) => id.startsWith(word));
	const names = [...titles.values()].flat();
	const singles = new Set(names.flatMap((name) => (name[1] ? [] : name)));
	const firsts = new Set(names.map(([first]) => first));
	const namesTitle = (words: string[], at: number) =>
		singles.has(words[at]) ||
		(titles.get(startOf(words, at)) ?? []).some((name) =>
			name.every((part, offset) => words[at + offset] === part)
		);
	return (text) => {
		if (!text) return false;
		const words = wordsOf(text);
		return words.some((word, at) => namesId(word) || (firsts.has(word) && namesTitle(words, at)));
	};
}
