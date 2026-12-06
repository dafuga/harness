// @harness-uid u_gfp6bkgz67
import { trackerItemError } from './trackerItemError';
import { trackerClockMilliseconds } from './nextTrackerClock';
import type {
	TrackerCandidateRow,
	TrackerItemMatch,
	TrackerItemMatches,
	TrackerMatchOptions,
	TrackerMatchRow
} from './checkTrackerItem.types';

const fillerWords = new Set(
	`a an and are as at be been being but by can could did do does doing for from
had has have having he her his how i if in into is it its just me my no nor
not of on once only or our own same she should so some such than
that the their them then there these they this those through to too
until very was we were what when where which while who whom why will with
would you your yet again also any all both each few more most other about
between during further here
daniel please need needs needed now still re fwd fyi asap today tomorrow`.split(/\s+/)
);

export const trackerRecentCompletionMs = 14 * 86_400_000;

const equivalentPhrases: ReadonlyArray<readonly [RegExp, string]> = [
	[
		/\b(?:launch scheduler stalls? on dispatch timeouts?|hub stuck in (?:an? )?open transaction(?:; sessions vanish)?)\b/g,
		'dispatch stall'
	],
	[/\b(?:ad campaigns?|marketing ads?|paid ads?|paid advertising)\b/g, 'paid-advertising'],
	[/\b(?:cannot|can't|unable to) (?:launch again|relaunch)\b/g, 'relaunch blocked'],
	[/\b(?:re-launch|launch again)\b/g, 'relaunch'],
	[/\b(?:zombie|orphaned|stale) (?:running )?(?:runs?|sessions?)\b/g, 'stale-run'],
	[/\b(?:sign[- ]?in|log[- ]?in)\b/g, 'login'],
	[/\b(?:e[- ]?mails?|electronic mail)\b/g, 'email'],
	[/\b(?:crashes?|crashed|crashing)\b/g, 'crash'],
	[/\b(?:hangs?|hung|stalls?|stalled|stuck|freezes?|frozen)\b/g, 'stall'],
	[/\b(?:back up|backups?)\b/g, 'backup']
];

/** Rank lexical and semantic equivalents among the supplied Tracker rows. */
export function checkTrackerItem(
	rows: readonly TrackerMatchRow[],
	text: string | null | undefined,
	options: TrackerMatchOptions = {}
): TrackerItemMatches {
	const query = text?.trim();
	if (!query) throw trackerItemError('check needs some text to search for');
	const probe = matchWords(query);
	const concepts = matchWords(semanticText(query));
	const matches: TrackerItemMatches = { ignored: [], open: [] };
	if (!probe.size) return matches;

	for (const row of rows) {
		if (!isCandidate(row, options)) continue;
		const match =
			matchRow({ probe, concepts }, row, options.agent) ??
			submittedMatch({ probe, concepts }, row, options.agent);
		if (match) matches[row.status === 'ignored' ? 'ignored' : 'open'].push(match);
	}
	return { ignored: rank(matches.ignored), open: rank(matches.open) };
}

function isCandidate(
	row: TrackerMatchRow,
	{ excludeId, now }: TrackerMatchOptions
): row is TrackerCandidateRow {
	return (
		row.id !== excludeId &&
		!row.deleted &&
		row.title !== null &&
		row.status !== null &&
		(row.status !== 'done' ||
			Boolean(row.next_step && row.needs_daniel && !row.resolved) ||
			recentlyCompleted(row, now))
	);
}

function recentlyCompleted(row: TrackerMatchRow, now?: number): boolean {
	if (now === undefined) return false;
	const at = completionClock(row.clocks) || Date.parse(row.updated_at ?? '');
	return at >= now - trackerRecentCompletionMs && at <= now;
}

function completionClock(clocks?: string): number {
	if (!clocks) return 0;
	try {
		const status = (JSON.parse(clocks) as { status?: string } | null)?.status;
		return typeof status === 'string' ? trackerClockMilliseconds(status) : 0;
	} catch {
		return 0;
	}
}

function rank(matches: TrackerItemMatch[]): TrackerItemMatch[] {
	return matches
		.sort((a, b) => Number(b.same_agent) - Number(a.same_agent) || b.score - a.score)
		.slice(0, 5);
}

function matchWords(text: string): Set<string> {
	const words = new Set<string>();
	for (const word of text.toLowerCase().split(/[^a-z0-9]+/)) {
		if (word.length >= 2 && !fillerWords.has(word)) words.add(singularWord(word));
	}
	return words;
}

function singularWord(word: string): string {
	if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
	if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
	return word;
}

function semanticText(text: string): string {
	return equivalentPhrases.reduce(
		(normalized, [pattern, concept]) => normalized.replace(pattern, concept),
		text.toLowerCase().replace(/\bfix for good\b/g, '')
	);
}

function compare(probe: Set<string>, candidate: Set<string>) {
	const shared = [...probe].filter((word) => candidate.has(word));
	const sameWords = shared.length === probe.size && shared.length === candidate.size;
	if (shared.length < 2 && !sameWords) return { containment: 0, dice: 0, shared, sameWords };
	return {
		containment: shared.length / Math.min(probe.size, candidate.size),
		dice: (2 * shared.length) / (probe.size + candidate.size),
		shared,
		sameWords
	};
}

function bestMatch(
	probe: Set<string>,
	row: TrackerCandidateRow,
	normalize = (text: string) => text
) {
	const titleWords = matchWords(normalize(row.title));
	const title = compare(probe, titleWords);
	if (!titleWords.size || !row.question) return title;
	const both = compare(probe, matchWords(normalize(`${row.title} ${row.question}`)));
	if (both.dice > title.dice) return both;
	if (both.dice === title.dice && both.containment > title.containment) return both;
	return title;
}

function matchRow(
	{ probe, concepts }: { probe: Set<string>; concepts: Set<string> },
	row: TrackerCandidateRow,
	agent: unknown
): TrackerItemMatch | undefined {
	const lexical = bestMatch(probe, row);
	const semantic = bestMatch(concepts, row, semanticText);
	const ignored = row.status === 'ignored';
	const lexicalScore = matchScore(lexical, ignored);
	const semanticScore = matchScore(semantic, ignored);
	const similarity = semanticScore > lexicalScore ? semantic : lexical;
	const score = Math.max(lexicalScore, semanticScore);
	if (!score) return undefined;
	return {
		id: row.id,
		title: row.title,
		status: row.status,
		agent: row.agent ?? null,
		owner: row.owner ?? null,
		question: row.question ?? null,
		needs_daniel: Boolean(row.needs_daniel) && !row.resolved,
		score: Math.round(score * 100) / 100,
		shared: similarity.shared,
		same_agent: Boolean(agent) && row.agent === agent,
		...(ignored ? ignoredDetails(row) : {})
	};
}

/** A resubmitted long title matches the full one; the result still shows the stored title. */
function submittedMatch(
	probes: { probe: Set<string>; concepts: Set<string> },
	row: TrackerCandidateRow,
	agent: unknown
): TrackerItemMatch | undefined {
	if (!row.submitted_title || row.submitted_title === row.title) return undefined;
	const match = matchRow(probes, { ...row, title: row.submitted_title }, agent);
	return match && { ...match, title: row.title };
}

function ignoredDetails(row: TrackerCandidateRow) {
	return {
		ignored_reason: row.ignored_reason ?? null,
		ignored_by: row.ignored_by ?? null,
		ignored_at: row.ignored_at ?? null,
		ignored_until: row.ignored_until ?? null
	};
}

function matchScore(similarity: ReturnType<typeof compare>, ignored: boolean): number {
	if (ignored) return similarity.containment >= 0.6 ? similarity.containment : 0;
	if (similarity.dice <= 0.8 || (similarity.shared.length < 3 && !similarity.sameWords)) return 0;
	return similarity.dice;
}
