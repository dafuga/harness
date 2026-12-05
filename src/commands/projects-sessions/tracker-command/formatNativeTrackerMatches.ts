// @harness-uid u_r7qgepnoax
import type {
	TrackerItemMatch,
	TrackerItemMatches
} from '../../../utils/projects-sessions/checkTrackerItem.types';

export function formatNativeTrackerCheck(matches: TrackerItemMatches): string {
	if (!matches.ignored.length && !matches.open.length)
		return 'no similar items (not ignored, not already open)';
	return formatNativeTrackerMatches(matches, '');
}

/** List each match with who decided what, then say what to do instead of reporting it again. */
export function formatNativeTrackerMatches(matches: TrackerItemMatches, prefix: string): string {
	return [...ignoredLines(matches.ignored, prefix), ...openLines(matches.open, prefix)].join('\n');
}

function ignoredLines(matches: TrackerItemMatch[], prefix: string): string[] {
	if (!matches.length) return [];
	return [
		`${prefix}already reported, and Daniel decided to IGNORE it:`,
		...matches.flatMap((match) => [
			`  [${match.id.slice(0, 6)}] ${match.title}${match.agent ? ` (agent ${match.agent})` : ''}`,
			`      ${ignoredDecision(match)}`
		]),
		'  Use --new "<why different>" for genuinely separate work.'
	];
}

function ignoredDecision(match: TrackerItemMatch): string {
	const day = String(match.ignored_at ?? '').slice(0, 10);
	const until = match.ignored_until ? ` (until ${match.ignored_until})` : '';
	return `ignored ${day} by ${match.ignored_by ?? '?'}: ${match.ignored_reason ?? '(no reason)'}${until}`;
}

function openLines(matches: TrackerItemMatch[], prefix: string): string[] {
	if (!matches.length) return [];
	const [first] = matches;
	const short = first.id.slice(0, 6);
	const action =
		first.status === 'done' ? `tracker reopen ${short}` : `tracker note ${short} "..."`;
	const heading = matches.some(({ status }) => status === 'done')
		? 'similar Tracker work already exists:'
		: 'a similar item is already open:';
	return [
		`${prefix}${heading}`,
		...matches.map(openLine),
		`  Use ${action}, --parent ${short} for a subtask, or --new "<why different>".`
	];
}

function openLine({ id, title, status, needs_daniel, agent }: TrackerItemMatch): string {
	const details = [status, needs_daniel && 'needs Daniel', agent && `agent ${agent}`];
	return `  [${id.slice(0, 6)}] ${title}  (${details.filter(Boolean).join(', ')})`;
}
