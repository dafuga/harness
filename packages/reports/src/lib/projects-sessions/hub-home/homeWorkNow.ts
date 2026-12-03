// @harness-uid u_umjvzneh5k
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { homeText } from './homeTrackerText';

/** Notes the Tracker or Hub writes about an item, not progress its owner reported. */
export const automatedNote =
	/^(watchdog|auto-launch|launch |unblocked|hub message:|due scheduler|stopped: watchdog)/i;

const longest = 240;
/** The most the Hub accepts for this line: one longer row makes it drop a Mac's whole overview. */
const hubLimit = 300;

/** A sanitized line that fits the row; a longer one ends at a whole word with an ellipsis. */
function line(value: string | null | undefined, limit = longest): string | null {
	const text = homeText(value, Number.MAX_SAFE_INTEGER);
	if (!text || text.length <= limit) return text;
	const cut = text.slice(0, limit);
	const word = cut.lastIndexOf(' ');
	return `${cut.slice(0, word > 0 ? word : limit - 1)}…`;
}

/** Show a failed QA retest until the next substantive update on the item. */
export function latestFailedRetest(item: TrackerItemRecord): boolean {
	const latest = [...(item.notes_log ?? [])]
		.reverse()
		.find(({ text }) => !automatedNote.test(text.trim()) && !text.startsWith('Area claim on '));
	return /^(?:QA comment on [^\n]+\nFailed retest reported in QA\.|GitHub comment by [^\n]+\nFailed retest reported on GitHub\.)(?:\n|$)/.test(
		latest?.text ?? ''
	);
}

/**
 * @pure Where a piece of work really is: why it is blocked, or the latest milestone its owner
 * noted. Planning stages stay at their default for most items, so they cannot say this.
 */
export function homeWorkNow(item: TrackerItemRecord): string | null {
	if (latestFailedRetest(item)) return 'Failed retest reported';
	const blocked = blockSummary(item);
	if (blocked) return blocked;
	const claim = line(item.area_claim);
	const notes = item.notes_log ?? [];
	for (let index = notes.length - 1; index >= 0; index -= 1) {
		const text = notes[index]?.text.trim();
		if (text && !automatedNote.test(text) && !text.startsWith('Area claim on '))
			return line([claim, line(text)].filter(Boolean).join(' · '), hubLimit);
	}
	return claim;
}

function blockSummary(item: TrackerItemRecord): string | null {
	if (item.status !== 'blocked') return null;
	const reason = line(item.blocked_reason ?? item.question);
	return reason ? `Blocked: ${reason}` : null;
}
