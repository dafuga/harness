// @harness-uid u_ycw5btxt23
import { linkSegments } from '$reports/utils/strings/linkSegments';
import type { HomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
import { liveNotice, workStateLabel } from './hubHomeLive';
import type * as View from './hubHomeBoardView.types';
import type { HomeView } from './hubHomeView.types';

const computers: Record<string, string> = {
	'daniel-primary-mbp': 'Primary Mac',
	'harbor-mbp-2': 'MacBook 2',
	'grok-box': 'Box'
};

/** @pure The name Daniel calls a computer by; an unknown one keeps its own. */
export function boardComputerName(name: string | null): string | null {
	return name && (computers[name] ?? name);
}

const families: Record<string, string> = {
	fable: 'Fable',
	opus: 'Opus',
	sonnet: 'Sonnet',
	haiku: 'Haiku',
	sol: 'Sol',
	terra: 'Terra',
	luna: 'Luna'
};

/** @pure "claude-opus-5-5:high" reads "Opus 5.5"; an unknown name is shown as recorded. */
export function boardModel(model: string | null): string | null {
	if (!model) return null;
	const [name] = model.split(':');
	const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?/.exec(name);
	const gpt = /^gpt-(\d+(?:\.\d+)?)-([a-z]+)/.exec(name);
	const family = families[claude?.[1] ?? gpt?.[2] ?? name];
	if (!family) return name;
	const version = claude ? [claude[2], claude[3]].filter(Boolean).join('.') : gpt?.[1];
	return version ? `${family} ${version}` : family;
}

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** @pure A time as short as it can be and still be unambiguous. */
export function boardTime(value: string, now: number): string {
	const at = new Date(value);
	const days = Math.round(
		(new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000
	);
	if (days === 0) return clock.format(at);
	if (days === -1) return 'Yesterday';
	if (days === 1) return `Tomorrow ${clock.format(at)}`;
	return Math.abs(days) < 7 ? weekday.format(at) : date.format(at);
}

/** An unfinished, unblocked task's words: its queue place or launch hold, then its ETA. */
function openTime({ column, due, row }: View.BoardViewCard, now: number): string {
	/** A paused launch or a place in the queue says why a task waits, ahead of its due time. */
	if (column === 'todo' && (row.launchHold || row.runId)) return workStateLabel(row);
	if (due) {
		const label = column === 'progress' ? 'ETA' : 'Due';
		return Date.parse(due) < now ? `${label} passed` : `${label} ${boardTime(due, now)}`;
	}
	return column === 'progress' && row.startedAt ? `Started ${boardTime(row.startedAt, now)}` : '';
}

/** @pure The card's top-right words. */
export function boardCardTime(card: View.BoardViewCard, now: number): string {
	const { column, row } = card;
	if (column === 'done') return boardTime(row.updatedAt, now);
	if (column === 'needs') return '';
	if (column === 'waiting') return `since ${boardTime(row.updatedAt, now)}`;
	return openTime(card, now);
}

/** @pure A title as a card reads it: a link is named by its site; the panel keeps the whole link. */
export function boardTitle(title: string): string {
	return linkSegments(title)
		.map(({ href, text }) => (href ? new URL(href).hostname : text))
		.join('');
}

/** @pure What an empty column says. Under Work or Personal it names the area that is empty. */
export function emptyColumn(
	column: View.BoardColumnId,
	search: string,
	scope: HomeScope = 'both'
): string {
	const kind = scope === 'both' ? '' : `${scope} `;
	if (search) return `No matching ${kind}tasks`;
	if (kind) return column === 'needs' ? `No ${kind}tasks need you` : `No ${kind}tasks`;
	return column === 'needs' ? 'Nothing needs you' : 'Nothing here';
}

/** @pure Why the board shows only questions, and where to get the Mac app when none is linked. */
export function boardNotice(view: HomeView): { text: string; connect?: string } {
	// The Mac and iPhone apps read one computer themselves, and say how that read went.
	const own = view.native?.boardNotice;
	return own ? { text: own } : linkedNotice(view);
}

/** @pure The same, for the computers linked to a signed-in Hub account. */
function linkedNotice(view: HomeView): { text: string; connect?: string } {
	const reading = view.computers;
	if (!reading || view.agents === null) return { text: 'Asking your linked Mac for its tasks…' };
	const connect = view.linkedComputers ? undefined : view.connectMacHref;
	if (view.needsMac && !reading.unlisted)
		return {
			text: 'Connect your Mac. Open Harness on your Mac and sign in with the same Google account.',
			connect
		};
	if (reading.unlisted || (reading.linked && !reading.answered))
		return {
			text: 'No linked Mac answered, so only questions for you are listed. Open Harness on your Mac.'
		};
	return { text: `${liveNotice(reading)} Only questions for you are listed.`, connect };
}
