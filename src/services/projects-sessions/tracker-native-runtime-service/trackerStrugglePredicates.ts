// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { WatchdogPaneService } from '../WatchdogPaneService';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { folderTrustDialog } from '../watchdog-pane-service/folderTrustDialog';
import { paneBackgroundWork } from '../watchdog-pane-service/paneBackgroundWork';
import { isContextCheckpoint } from './trackerWatchdogContext';

const checkerFailNote =
	/\bchecker\s+(?:escalate|verdict\s+FAIL)\b|\bverdict\s*[:=]\s*(?:FAIL|escalate)\b|^checker:\s*(?:fail|escalate)\b/i;
const commandFixPattern = /\b(?:tool fix|command fix|command-fix|fix in the commands)\b/i;
const sharedCheckFailed = /\bShared check failed\b/i;
const watchdogOrLaunchNote = /^(?:\[?watchdog\b|auto-launch(?:ed)?\b|dispatch(?:ed)?\b|overdue\b)/i;
const escalationNotePattern =
	/^(?:stopped:\s*auto-escalat|auto-escalat(?:ed|ing)\b|escalated\s+(?:from|run)\b)/i;
const menuSelectionPattern =
	/(?:Use arrow keys|Press Enter|Enter to confirm|Select an option|Choose an option)/i;
const numberedItemPattern = /^\s*(?:[›❯>*]\s*)?1\.\s+/m;
const timerNotePattern =
	/(?:wait(?:ing)?\s+(?:on\s+)?(?:wait\s+)?timer\s+until|timer\s+until|sleeping\s+until|retry\s+after)\s+([^\s,);]+)/i;

export interface ParsedNote {
	at: number;
	text: string;
}

export function parseTimeMs(raw: string | number | null | undefined): number | null {
	if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
	if (!raw) return null;
	const trimmed = String(raw).trim();
	if (/^\d+$/.test(trimmed)) return parseEpochDigits(trimmed);
	const parsed = Date.parse(trimmed);
	return Number.isFinite(parsed) ? parsed : null;
}

function parseEpochDigits(trimmed: string): number | null {
	const value = Number(trimmed);
	if (!Number.isFinite(value)) return null;
	return trimmed.length <= 10 ? value * 1000 : value;
}

export function parsedNotes(item: TrackerItem): ParsedNote[] {
	return (item.notes_log ?? [])
		.map((n) => ({ at: parseTimeMs(n.at) ?? 0, text: n.text }))
		.sort((a, b) => a.at - b.at);
}

export function lastEscalationTime(store: TrackerPersistenceService, item: TrackerItem): number {
	const fromNotes = maxMatchingTime(parsedNotes(item), (n) => escalationNotePattern.test(n.text));
	const fromItemMeta = parseJsonTime(store.getMeta(`tracker_struggle_escalation:${item.id}`));
	const fromQuotaMeta = maxQuotaEscalationTime(store, item.id);
	return Math.max(fromNotes, fromItemMeta, fromQuotaMeta);
}

function maxMatchingTime(notes: readonly ParsedNote[], match: (n: ParsedNote) => boolean): number {
	let latest = 0;
	for (const note of notes) if (match(note) && note.at > latest) latest = note.at;
	return latest;
}

function isSameModelRetryEvent(e: { fromModel?: string; toModel?: string; outcome?: string }) {
	return e.outcome === 'relaunched' && Boolean(e.fromModel) && e.fromModel === e.toModel;
}

function maxQuotaEscalationTime(store: TrackerPersistenceService, itemId: string): number {
	const raw = store.getMeta('tracker_quota_escalations');
	if (!raw) return 0;
	try {
		const events = JSON.parse(raw) as {
			itemId?: string;
			at?: number;
			fromModel?: string;
			toModel?: string;
			outcome?: string;
		}[];
		return events.reduce(
			(max, e) =>
				e.itemId === itemId && typeof e.at === 'number' && e.at > max && !isSameModelRetryEvent(e)
					? e.at
					: max,
			0
		);
	} catch {
		return 0;
	}
}

export function parseJsonTime(raw: string | null): number {
	if (!raw) return 0;
	try {
		const parsed = JSON.parse(raw) as { at?: number } | number;
		if (typeof parsed === 'number') return parsed;
		return typeof parsed?.at === 'number' ? parsed.at : 0;
	} catch {
		return parseTimeMs(raw) ?? 0;
	}
}

export function checkerEscalationNote(
	notes: readonly ParsedNote[],
	run: TrackerListedRun
): ParsedNote | undefined {
	const cutoff = (run.queued_at ?? run.started_at ?? 0) - 60_000;
	const latest = [...notes].reverse().find((n) => checkerFailNote.test(n.text));
	if (!latest || latest.at < cutoff) return undefined;
	const consumed = notes.some((n) => n.at >= latest.at && escalationNotePattern.test(n.text));
	return consumed ? undefined : latest;
}

export function stuckMenuOrTrustReason(
	pane: WatchdogPane | undefined,
	now: number,
	paneService: WatchdogPaneService
): string | undefined {
	if (!pane?.live || !pane.screen) return undefined;
	const trust = folderTrustDialog(pane.screen, !pane.attached);
	if (trust && isStuckTrust(trust, pane, now)) {
		return `${trust.cli} folder trust prompt blocking session in ${pane.name}`;
	}
	const dialog = paneService.startupPrompt(pane);
	if (
		dialog &&
		(!dialog.confirmable || dialog.kind !== 'folder trust' || now - pane.createdAt >= 2 * 60_000)
	) {
		return `stuck on ${dialog.cli} ${dialog.kind} in ${pane.name}`;
	}
	return screenMenuReason(pane.screen, pane.name);
}

function isStuckTrust(
	trust: NonNullable<ReturnType<typeof folderTrustDialog>>,
	pane: WatchdogPane,
	now: number
): boolean {
	return trust.cli === 'gemini' || !trust.confirmable || now - pane.createdAt >= 2 * 60_000;
}

function screenMenuReason(screen: string, paneName: string): string | undefined {
	if (/Do you trust the contents of this (?:project|folder|workspace)\?/i.test(screen)) {
		return `folder trust prompt blocking session in ${paneName}`;
	}
	if (menuSelectionPattern.test(screen) && numberedItemPattern.test(screen)) {
		return `interactive menu prompt blocking session in ${paneName}`;
	}
	return undefined;
}

export function failedSharedCheckAt(
	notes: readonly ParsedNote[],
	run: TrackerListedRun,
	pane: WatchdogPane | undefined,
	now: number
): number | undefined {
	const latest = [...notes].reverse().find((n) => sharedCheckFailed.test(n.text));
	if (!latest || now - latest.at < 30 * 60_000) return undefined;
	if (hasCheckFollowup({ notes, run, pane, failAt: latest.at, now })) return undefined;
	return latest.at;
}

function hasCheckFollowup(context: {
	notes: readonly ParsedNote[];
	run: TrackerListedRun;
	pane?: WatchdogPane;
	failAt: number;
	now: number;
}): boolean {
	const { notes, run, pane, failAt, now } = context;
	if (notes.some((n) => n.at >= failAt && escalationNotePattern.test(n.text))) return true;
	if (notes.some((n) => n.at > failAt && !watchdogOrLaunchNote.test(n.text))) return true;
	if ((run.activity_at ?? 0) > failAt || (run.resumed_at ?? 0) > failAt) return true;
	return Boolean(pane && pane.activity > failAt && now - pane.activity < 30 * 60_000);
}

export function hasActiveWaitTimer(
	store: TrackerPersistenceService,
	item: TrackerItem,
	pane: WatchdogPane | undefined,
	now: number
): boolean {
	if (pane && paneBackgroundWork(pane)) return true;
	const scheduled = [item.remind_at, item.parked_until, item.schedule_hold?.until];
	if (scheduled.some((t) => (parseTimeMs(t) ?? 0) > now)) return true;
	if (store.getMeta(`harness_recurring_work:${item.id}`) || hasBoxJob(store, item.id)) return true;
	return hasFutureTimerNote(parsedNotes(item), now);
}

function hasFutureTimerNote(notes: readonly ParsedNote[], now: number): boolean {
	for (const note of notes) {
		if (watchdogOrLaunchNote.test(note.text)) continue;
		const match = timerNotePattern.exec(note.text);
		if (match && (parseTimeMs(match[1]) ?? 0) > now) return true;
	}
	return false;
}

function hasBoxJob(store: TrackerPersistenceService, itemId: string): boolean {
	try {
		return Boolean(
			store.database.prepare('SELECT 1 FROM box_jobs WHERE item_id = ? LIMIT 1').get(itemId)
		);
	} catch {
		return false;
	}
}

export function lastIdleActivityMs(
	run: TrackerListedRun,
	notes: readonly ParsedNote[],
	pane: WatchdogPane | undefined
): number {
	const base = Math.max(
		run.resumed_at ?? 0,
		run.started_at ?? 0,
		run.queued_at ?? 0,
		run.activity_at ?? 0
	);
	const paneAt = pane?.live ? pane.activity : 0;
	const noteAt = maxMatchingTime(notes, (n) => !watchdogOrLaunchNote.test(n.text));
	return Math.max(base, paneAt, noteAt);
}

export function isCommandFixItem(item: TrackerItem): boolean {
	return commandFixPattern.test(`${item.title}\n${item.next_step ?? ''}`);
}

export function priorNotDoneRuns(
	runs: readonly TrackerListedRun[],
	currentRunId: number
): TrackerListedRun[] {
	return runs.filter((r) => {
		if (r.id === currentRunId) return false;
		if (r.state !== 'finished' && r.ended_at == null) return false;
		if (r.outcome === 'done') return false;
		if (r.failure_reason && isContextCheckpoint(r.failure_reason)) return false;
		return !/context handoff|80k.*handoff|resume from:/i.test(r.failure_reason ?? '');
	});
}
