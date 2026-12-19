// @harness-uid u_ycw5btxt23
import { linkSegments } from '$reports/utils/strings/linkSegments';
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
	luna: 'Luna',
	astra: 'Astra',
	ember: 'Ember'
};

const geminiFamilies: Record<string, string> = {
	neon: 'Gemini Neon',
	carbon: 'Gemini Carbon',
	helium: 'Gemini Helium',
	hydrogen: 'Gemini Hydrogen',
	pro: 'Gemini Pro',
	flash: 'Gemini Flash'
};

function boardClaudeOrGpt(lower: string): string | null {
	const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?/.exec(lower);
	const gpt = /^gpt-(\d+(?:\.\d+)?)-([a-z]+)/.exec(lower);
	const family = families[claude?.[1] ?? gpt?.[2] ?? lower];
	if (!family) return null;
	const version = claude ? [claude[2], claude[3]].filter(Boolean).join('.') : gpt?.[1];
	return version ? `${family} ${version}` : family;
}

/** @pure "claude-opus-5-5:high" reads "Opus 5.5"; "gemini-4-neon-medium" reads "Gemini Neon". */
export function boardModel(model: string | null): string | null {
	if (!model) return null;
	const [name] = model.split(':');
	const lower = name.trim().toLowerCase();
	const gemini = /^gemini(?:-[\d.]+)?-([a-z]+)/.exec(lower);
	if (gemini?.[1] && geminiFamilies[gemini[1]]) return geminiFamilies[gemini[1]];
	return boardClaudeOrGpt(lower) ?? name;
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
	if (Math.abs(days) < 7) return weekday.format(at);
	// The year is stated only when it is not the year being viewed.
	return at.getFullYear() === new Date(now).getFullYear()
		? date.format(at)
		: `${date.format(at)} ${at.getFullYear()}`;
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

/** @pure A title without Tracker chrome: no "Original title:" label, no space before a colon. */
export function tidyTitle(title: string): string {
	return title.replace(/^\s*Original title:\s*/i, '').replace(/\s+:/g, ':');
}

/** @pure Internal noise an excerpt never needs: Tracker answer/message ids and long hashes. */
export function scrubInternal(text: string): string {
	return text
		.replace(/\b\d{12,}(?:-\d+)*-[a-z0-9]{4,}\b/gi, '')
		.replace(/^\s*[0-9a-f]{8,}\.\s*/, '')
		.replace(/\b[0-9a-f]{32,}\b/gi, '')
		.replace(/\s{2,}/g, ' ')
		.trim();
}

/** @pure A title as a card reads it: a link is named by its site; the panel keeps the whole link. */
export function boardTitle(title: string): string {
	return scrubInternal(
		linkSegments(tidyTitle(title))
			.map(({ href, text }) => (href ? new URL(href).hostname : text))
			.join('')
	);
}

/** @pure What an empty column says. */
export function emptyColumn(column: View.BoardColumnId, search: string): string {
	if (search) return 'No matching tasks';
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
			text: "Can't reach your Mac, so only questions for you are listed. Open Harness on your Mac."
		};
	return { text: `${liveNotice(reading)} Only questions for you are listed.`, connect };
}
