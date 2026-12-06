// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { WatchdogPaneService, watchdogManualPrefix } from '../WatchdogPaneService';
import type { WatchdogPane, WatchdogScan } from '../WatchdogPaneService.types';
import {
	checkerEscalationNote,
	failedSharedCheckAt,
	hasActiveWaitTimer,
	isCommandFixItem,
	lastEscalationTime,
	lastIdleActivityMs,
	parsedNotes,
	priorNotDoneRuns,
	stuckMenuOrTrustReason
} from './trackerStrugglePredicates';

export type StruggleSignalKind =
	| 'checker-escalate'
	| 'pane-menu-or-trust-prompt'
	| 'failed-shared-check-no-followup'
	| 'idle-over-60m'
	| 'command-fix-second-attempt'
	| 'repeated-not-done-runs';

export interface RunStruggleSignal {
	run: TrackerListedRun;
	item: TrackerItem;
	pane?: WatchdogPane;
	kind: StruggleSignalKind;
	reason: string;
	capped: boolean;
	cappedUntil?: number;
}

export const struggleEscalationCooldownMs = 6 * 60 * 60_000;
const idleThresholdMs = 60 * 60_000;
const sessionNamePattern = /^auto-([a-z0-9]{6,10})(?:-r([1-9][0-9]*))?$/;

export function detectRunStruggles(
	store: TrackerPersistenceService,
	{ rows, snapshot }: { rows: readonly TrackerItem[]; snapshot: WatchdogScan }
): RunStruggleSignal[] {
	const activeRuns = activeLocalRuns(store);
	if (!activeRuns.length) return [];
	const itemsById = new Map(rows.map((item) => [item.id, item]));
	const runsRepo = new TrackerRunReadRepository(store.database, store.node);
	const paneService = new WatchdogPaneService();
	const seenItems = new Set<string>();
	const signals: RunStruggleSignal[] = [];
	for (const run of activeRuns) {
		if (seenItems.has(run.item_id)) continue;
		const item = itemsById.get(run.item_id);
		if (!item || item.deleted || item.status === 'done' || item.status === 'ignored') continue;
		seenItems.add(item.id);
		const history = runsRepo.list({ itemId: item.id, includeActive: true });
		const pane = findRunPane(snapshot.panes, run, item.id);
		const detected = classifyRunStruggle(store, {
			run,
			item,
			pane,
			history,
			snapshot,
			paneService
		});
		if (detected) signals.push(detected);
	}
	return signals;
}

function activeLocalRuns(store: TrackerPersistenceService): TrackerListedRun[] {
	return store.database
		.prepare(
			`SELECT id, item_id, attempt, rung, cli, model, effort, pinned, kind, project, state, outcome,
			failure_reason, queued_at, started_at, ended_at, resumed_at, eta_at, escalated_from,
			tmux, activity_at, observed_at, watch_pane, source_repo
			FROM runs WHERE state IN ('running', 'verifying') ORDER BY id ASC`
		)
		.all() as TrackerListedRun[];
}

function matchesExactPane(pane: WatchdogPane, run: TrackerListedRun): boolean {
	if (run.watch_pane) return pane.key === run.watch_pane;
	return Boolean(run.tmux && pane.name === run.tmux);
}

function findRunPane(
	panes: readonly WatchdogPane[],
	run: TrackerListedRun,
	itemId: string
): WatchdogPane | undefined {
	const live = panes.filter((pane) => pane.live);
	const exact = live.find((pane) => matchesExactPane(pane, run));
	if (exact) return exact;
	return live.find((pane) => {
		const match = sessionNamePattern.exec(pane.name);
		if (match) {
			const [, prefix, runId] = match;
			return runId ? Number(runId) === run.id : itemId.startsWith(prefix);
		}
		const manual = watchdogManualPrefix(pane.name);
		return Boolean(manual && itemId.startsWith(manual));
	});
}

function classifyRunStruggle(
	store: TrackerPersistenceService,
	context: {
		run: TrackerListedRun;
		item: TrackerItem;
		pane?: WatchdogPane;
		history: readonly TrackerListedRun[];
		snapshot: WatchdogScan;
		paneService: WatchdogPaneService;
	}
): RunStruggleSignal | undefined {
	const { run, item, pane, history, snapshot, paneService } = context;
	const notes = parsedNotes(item);
	const match = pickSignal(store, { run, item, pane, history, notes, snapshot, paneService });
	if (!match) return undefined;
	const lastEscalated = lastEscalationTime(store, item);
	const capped = lastEscalated > 0 && snapshot.now - lastEscalated < struggleEscalationCooldownMs;
	return {
		run,
		item,
		pane,
		kind: match.kind,
		reason: match.reason,
		capped,
		...(capped ? { cappedUntil: lastEscalated + struggleEscalationCooldownMs } : {})
	};
}

function pickSignal(
	store: TrackerPersistenceService,
	context: {
		run: TrackerListedRun;
		item: TrackerItem;
		pane?: WatchdogPane;
		history: readonly TrackerListedRun[];
		notes: ReturnType<typeof parsedNotes>;
		snapshot: WatchdogScan;
		paneService: WatchdogPaneService;
	}
): { kind: StruggleSignalKind; reason: string } | undefined {
	const { run, item, pane, history, notes, snapshot, paneService } = context;
	const checker = checkerEscalationNote(notes, run);
	if (checker) return { kind: 'checker-escalate', reason: checker.text };
	const dialogReason = stuckMenuOrTrustReason(pane, snapshot.now, paneService);
	if (dialogReason) return { kind: 'pane-menu-or-trust-prompt', reason: dialogReason };
	const failedAt = failedSharedCheckAt(notes, run, pane, snapshot.now);
	if (failedAt !== undefined) {
		const mins = Math.round((snapshot.now - failedAt) / 60_000);
		return {
			kind: 'failed-shared-check-no-followup',
			reason: `shared check failed ${mins}m ago with no follow-up`
		};
	}
	if (!hasActiveWaitTimer(store, item, pane, snapshot.now)) {
		const idleMs = snapshot.now - lastIdleActivityMs(run, notes, pane);
		if (idleMs > idleThresholdMs) {
			return { kind: 'idle-over-60m', reason: `session idle for ${Math.round(idleMs / 60_000)}m` };
		}
	}
	return pickAttemptOrRetrySignal(item, run, history);
}

function pickAttemptOrRetrySignal(
	item: TrackerItem,
	run: TrackerListedRun,
	history: readonly TrackerListedRun[]
): { kind: StruggleSignalKind; reason: string } | undefined {
	const prior = priorNotDoneRuns(history, run.id);
	const attempt = run.attempt ?? 1;
	if (isCommandFixItem(item) && (attempt >= 2 || prior.length >= 1)) {
		return {
			kind: 'command-fix-second-attempt',
			reason: `command-fix item on attempt ${Math.max(attempt, prior.length + 1)}`
		};
	}
	if (prior.length >= 2) {
		return {
			kind: 'repeated-not-done-runs',
			reason: `${prior.length} prior runs ended without completion`
		};
	}
	return undefined;
}

export function hasPendingCheckerEscalation(store: TrackerPersistenceService): boolean {
	try {
		return Boolean(
			store.database
				.prepare(
					`SELECT 1 FROM runs r JOIN item_notes n ON n.item_id = r.item_id
					WHERE r.state IN ('running', 'verifying')
					AND (lower(n.text) LIKE '%checker escalate%' OR lower(n.text) LIKE '%verdict: fail%' OR lower(n.text) LIKE '%verdict fail%')
					AND NOT EXISTS (SELECT 1 FROM item_notes e WHERE e.item_id = r.item_id AND e.hlc >= n.hlc AND (lower(e.text) LIKE 'stopped: auto-escalat%' OR lower(e.text) LIKE 'auto-escalat%'))
					LIMIT 1`
				)
				.get()
		);
	} catch {
		return false;
	}
}
