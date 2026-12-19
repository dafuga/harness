// @harness-uid u_jjlhcttqos
import type { TrackerMapLink } from '../../../utils/projects-sessions/trackerMapLink.types';
import type {
	TrackerMapClaimRow,
	TrackerMapCounts
} from '../../../repositories/projects-sessions/TrackerMapProgressRepository.types';
import type { TrackerGithubMapTicket } from '../TrackerMapProgressService.types';

const dropped = new Set(['not_planned', 'duplicate']);

/** Count a map's tickets. Closed as not planned or duplicate leaves the total. */
export function countTrackerMapTickets(
	tickets: readonly TrackerGithubMapTicket[],
	claimed: ReadonlySet<number>,
	checkedAt: string
): TrackerMapCounts {
	const counts = { done: 0, total: 0, working: 0, blocked: 0, checkedAt };
	for (const ticket of tickets) {
		if (ticket.state === 'closed') {
			if (dropped.has(ticket.state_reason ?? '')) continue;
			counts.total++;
			counts.done++;
			continue;
		}
		counts.total++;
		if (isWorking(ticket, claimed)) counts.working++;
		if ((ticket.issue_dependencies_summary?.blocked_by ?? 0) > 0) counts.blocked++;
	}
	return counts;
}

function isWorking(ticket: TrackerGithubMapTicket, claimed: ReadonlySet<number>): boolean {
	return Boolean(ticket.assignees?.length) || claimed.has(ticket.number);
}

/** Ticket numbers named by open items: a `<repo>#<n>` title or the ticket URL in notes. */
export function trackerClaimedTickets(
	rows: readonly TrackerMapClaimRow[],
	link: TrackerMapLink
): Set<number> {
	const repo = escape(link.repo);
	const title = new RegExp(`^(?:${escape(link.owner)}/)?${repo}#([1-9][0-9]*)\\b`, 'i');
	const url = new RegExp(
		`github\\.com/${escape(link.owner)}/${repo}/issues/([1-9][0-9]*)(?![0-9])`,
		'gi'
	);
	const claimed = new Set<number>();
	for (const row of rows) {
		const named = title.exec(row.title ?? '');
		if (named) claimed.add(Number(named[1]));
		for (const match of (row.notes ?? '').matchAll(url)) claimed.add(Number(match[1]));
	}
	claimed.delete(link.number);
	return claimed;
}

function escape(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
