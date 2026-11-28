// @harness-uid u_ljcjhsfijb
import type { ColumnAnnouncementInput } from './hubColumnAnnounce.types';

function isCount(value: number): boolean {
	return Number.isInteger(value) && value >= 0;
}

function isPossible(input: ColumnAnnouncementInput): boolean {
	const { position, total, count } = input;
	const needsYou = input.needsYou ?? 0;
	const shown = input.shown ?? 0;
	if (![position, total, count, needsYou, shown].every(isCount)) return false;
	if (total < 1 || position < 1 || position > total) return false;
	return needsYou <= count && shown <= count;
}

function taskSentence(count: number): string {
	if (count === 0) return 'No tasks.';
	return count === 1 ? '1 task.' : `${count} tasks.`;
}

/** @pure The live-region sentence for a newly shown board column. */
export function columnAnnouncement(input: ColumnAnnouncementInput): string {
	if (!isPossible(input)) throw new RangeError('Impossible column numbers');
	const { label, position, total, count, shown } = input;
	const needsYou = input.needsYou ?? 0;
	const parts = [`${label}, column ${position} of ${total}.`, taskSentence(count)];
	if (needsYou > 0) parts.push(needsYou === 1 ? '1 needs you.' : `${needsYou} need you.`);
	if (shown !== undefined && shown < count) parts.push(`Showing ${shown}.`);
	return parts.join(' ');
}
