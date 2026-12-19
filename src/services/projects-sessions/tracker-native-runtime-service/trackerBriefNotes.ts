// @harness-uid u_bl6xl2h4a3
import type {
	TrackerItem,
	TrackerItemNote
} from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { isTrackerResumeNote } from '../../../utils/projects-sessions/isTrackerResumeNote';
import { hubSessionMessages } from '../../../utils/projects-sessions/hubSessionMessages';

const recentCount = 10;
const recentChars = 6_000;
const noteChars = 1_200;
const handoffChars = 4_000;
const undeliveredCount = 5;
/** Tracker's own bookkeeping, which carries nothing a new session acts on. */
const routineNote = /^(?:watchdog context:|Closed finished run session |auto-launch requested )/;

const cut = (text: string, limit: number) =>
	text.length > limit ? `${text.slice(0, limit)}…` : text;

export function trackerBriefNotes(item: TrackerItem, recovery: boolean) {
	const handoff = recovery
		? item.notes_log.filter(({ text }) => isTrackerResumeNote(text)).at(-1)
		: undefined;
	return [
		recentNotes(item, handoff),
		undeliveredHandoffs(item, recovery),
		handoff && `## Last handoff\n\n${cut(handoff.text, handoffChars)}`
	];
}

/**
 * Run-scoped Hub handoffs whose run ended before delivery. They were never typed into another
 * pane; they survive here, derived from the item's notes, until the successor replies to each
 * exactly once. A still-stored handoff counts only on a recovery launch, whose predecessor run
 * has already ended by definition.
 */
function undeliveredHandoffs(item: TrackerItem, recovery: boolean) {
	const lost = hubSessionMessages(item.notes_log).filter(
		(message) =>
			message.target.kind === 'run' &&
			message.replies.length === 0 &&
			((message.status === 'refused' && /has ended/.test(message.reason ?? '')) ||
				(recovery && message.status === 'stored'))
	);
	if (!lost.length) return undefined;
	const lines = lost.slice(-undeliveredCount).map((message) => {
		const target = message.target.kind === 'run' ? message.target : undefined;
		return `- ${message.id} to run ${target?.node}#${target?.runId} at ${message.at}: ${cut(message.text, noteChars)} Acknowledge exactly once with tracker reply ${message.id} "<your reply>".`;
	});
	return [
		'## Undelivered handoffs from earlier runs',
		'',
		'These Hub messages were addressed to a run that ended before delivery, so they were not typed into any pane. Read each one as part of this recovery and acknowledge each exactly once with `tracker reply <id> "<your reply>"` after acting on it.',
		'',
		...lines
	].join('\n');
}

function recentNotes(item: TrackerItem, handoff?: TrackerItemNote) {
	const useful = item.notes_log.filter((note) => note !== handoff && !routineNote.test(note.text));
	const lines: string[] = [];
	let used = 0;
	for (const { at, text } of useful.slice(-recentCount).reverse()) {
		const line = `- ${at} ${cut(text, noteChars)}`;
		used += line.length + 1;
		if (used > recentChars) break;
		lines.unshift(line);
	}
	if (!lines.length) return undefined;
	const hidden = useful.length - lines.length;
	const partial = hidden > 0 || useful.some(({ text }) => text.length > noteChars);
	const pointer =
		partial &&
		`${hidden} earlier notes are not shown and … marks a cut note. \`tracker show ${item.id.slice(0, 6)} --notes-page 1\` pages through every note.`;
	return ['## Recent notes\n', ...lines, ...(pointer ? [pointer] : [])].join('\n');
}
