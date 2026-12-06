// @harness-uid u_kw7hf3onif
import type { Elements } from './designCropCandidates.types';

const overdueCopy =
	/\boverdue(?:\s+by)?\s+\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?|h|hr(?:s)?|hour(?:s)?|d|day(?:s)?|w|wk(?:s)?|week(?:s)?)\b|\b\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?|h|hr(?:s)?|hour(?:s)?|d|day(?:s)?|w|wk(?:s)?|week(?:s)?)\s+overdue\b/i;

const bannedCopy: [RegExp, string][] = [
	[/\brun\s*time\s+not\s+measured\b/i, 'Run time not measured'],
	[/\b(?:render|load|build|response|exec(?:ution)?)\s*time\s+not\s+measured\b/i, 'internal timing not measured'],
	[/\b(?:debug\s+(?:info|mode|output)|stack\s*trace|heap\s+size|memory\s+rss)\b/i, 'debug/telemetry jargon'],
	[/\b(?:lorem\s+ipsum|placeholder\s+text|todo\s*:|fixme\s*:)\b/i, 'placeholder/TODO text'],
	[/\bdana(?:\.|_)[a-z]+\b|\bd\.fugere\b|\bdfugere\b|\b(?:dan|daniel)\s+fugere\b/i, 'personal name or handle']
];

/** Pure: enforces design-patterns copy rules (rule 5 Due now, banned jargon/placeholders) on rendered plan elements. */
export function planDesignRulesFault(elements: Elements): string | undefined {
	const bodyText = elements
		.map((el) => el.text.trim())
		.filter(Boolean)
		.join(' ');
	if (!bodyText) return undefined;
	const overdue = overdueCopy.exec(bodyText);
	if (overdue) {
		return `Design copy violates design-patterns rule 5 ("${overdue[0]}"): use "Due now" instead of "overdue Nh".`;
	}
	const hit = bannedCopy.find(([re]) => re.test(bodyText));
	if (hit) {
		return `Design copy contains forbidden jargon or placeholder text ("${hit[1]}"): replace with plain user-facing copy.`;
	}
	return undefined;
}
