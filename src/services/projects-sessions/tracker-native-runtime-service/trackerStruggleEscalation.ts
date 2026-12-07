// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { dispatchRunRows } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerDispatcherService } from '../../agents-providers/TrackerDispatcherService';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerWatchdogLaunch } from './trackerSessionHealth.types';
import {
	appendQuotaEscalation,
	formatStruggleHandoffNote,
	hasPriorSameModelCheckRetry,
	nextStruggleStep,
	type StruggleEscalationStep
} from './trackerStruggleLadder';
import type { RunStruggleSignal } from './trackerStruggleSignals';
import { detectRunStruggles } from './trackerStruggleSignals';
import type { TrackerWatchdogStop, WatchdogSessionHost } from './trackerWatchHostSessions.types';

export type { StruggleEscalationStep } from './trackerStruggleLadder';
export { nextStruggleStep } from './trackerStruggleLadder';

export async function escalateStrugglingRuns(
	host: WatchdogSessionHost,
	scan: {
		rows: readonly TrackerItem[];
		snapshot: WatchdogScan;
		launch?: TrackerWatchdogLaunch;
		settle?: TrackerDispatcherService;
		stop?: TrackerWatchdogStop;
	},
	signal: AbortSignal
): Promise<Set<string>> {
	const { rows, snapshot, launch, settle, stop } = scan;
	if (!settle && !launch) return new Set();
	const signals = detectRunStruggles(host.store, { rows, snapshot });
	const handled = new Set<string>();
	for (const entry of signals) {
		if (entry.capped) continue;
		await applyStruggleEscalation(host, { entry, snapshot, launch, settle, stop, handled }, signal);
	}
	return handled;
}

async function applyStruggleEscalation(
	{ store, items, driver }: WatchdogSessionHost,
	context: {
		entry: RunStruggleSignal;
		snapshot: WatchdogScan;
		launch?: TrackerWatchdogLaunch;
		settle?: TrackerDispatcherService;
		stop?: TrackerWatchdogStop;
		handled: Set<string>;
	},
	signal: AbortSignal
): Promise<void> {
	const { entry, snapshot, launch, settle, stop, handled } = context;
	const { run, item, pane } = entry;
	const sameModelRetry =
		entry.kind === 'failed-shared-check-no-followup' && !hasPriorSameModelCheckRetry(store, item);
	const step = nextStruggleStep(run, { item, sameModelRetry });
	const note = formatStruggleHandoffNote(entry, step);
	const receipt = findReceipt(store, item.id, run.id);
	await closeActivePane({ driver, receipt, entry, stop }, signal);
	await finishAbandonedRun({
		store,
		receipt,
		runId: run.id,
		itemId: item.id,
		note,
		now: snapshot.now,
		settle
	});
	recordItemJournalAndMeta({ store, entry, step, note, now: snapshot.now });
	if (pane?.key) handled.add(pane.key);
	if (run.watch_pane) handled.add(run.watch_pane);
	if (!step.needsDaniel && step.rung) {
		await relaunchEscalatedItem({ items, item, runId: run.id, step, settle, launch });
	}
}

async function relaunchEscalatedItem(context: {
	items: WatchdogSessionHost['items'];
	item: TrackerItem;
	runId: number;
	step: StruggleEscalationStep;
	settle?: TrackerDispatcherService;
	launch?: TrackerWatchdogLaunch;
}): Promise<void> {
	const { items, item, runId, step, settle, launch } = context;
	const fresh = items.getStored(item.id);
	if (!fresh || !step.rung) return;
	if (settle) {
		await settle.request(item.id, {
			source: 'recovery',
			token: randomUUID(),
			expectedAuto: fresh.auto ?? null,
			rung: step.rung,
			escalatedFromRunId: runId
		});
		return;
	}
	if (launch) await launch(fresh, { token: randomUUID(), rung: step.rung });
}

function findReceipt(
	store: TrackerPersistenceService,
	itemId: string,
	runId: number
): TrackerRunReceipt | undefined {
	const node = canonicalNode(store.node, {});
	return dispatchRunRows(store.database, node, itemId).find(
		(candidate) => candidate.node === node && candidate.id === runId
	);
}

async function closeActivePane(
	context: {
		driver: WatchdogSessionHost['driver'];
		receipt?: TrackerRunReceipt;
		entry: RunStruggleSignal;
		stop?: TrackerWatchdogStop;
	},
	signal: AbortSignal
): Promise<void> {
	const { driver, receipt, entry, stop } = context;
	if (stop && receipt) {
		await stop(receipt, signal);
		return;
	}
	if (entry.pane && driver.close) {
		const cli = entry.run.cli === 'codex' || entry.run.cli === 'claude' ? entry.run.cli : 'gemini';
		await driver.close(
			{
				pane: entry.pane,
				cli,
				attempt: String(entry.run.attempt ?? 1),
				force: true,
				stillComplete: () => false
			},
			signal
		);
	}
}

async function finishAbandonedRun(context: {
	store: TrackerPersistenceService;
	receipt?: TrackerRunReceipt;
	runId: number;
	itemId: string;
	note: string;
	now: number;
	settle?: TrackerDispatcherService;
}): Promise<void> {
	const { store, receipt, runId, itemId, note, now, settle } = context;
	if (settle && receipt) {
		const recorded = await settle.record(itemId, receipt, {
			type: 'final-report',
			outcome: 'abandoned',
			reason: note
		});
		if (recorded.status === 'recorded') return;
	}
	store.database
		.prepare(
			"UPDATE runs SET state = 'finished', outcome = 'abandoned', ended_at = ?, failure_reason = ? WHERE id = ? AND state IN ('running', 'verifying')"
		)
		.run(now, note, runId);
}

function recordItemJournalAndMeta(context: {
	store: TrackerPersistenceService;
	entry: RunStruggleSignal;
	step: StruggleEscalationStep;
	note: string;
	now: number;
}): void {
	const { store, entry, step, note, now } = context;
	const { item, run, pane, kind, reason } = entry;
	const fields: Record<string, string | number | null> = step.needsDaniel
		? {
				'note+': note,
				needs_daniel: 1,
				resolved: 0,
				chief_review: null,
				question: `Session ${pane?.name ?? `run ${run.id}`} struggled on ${step.fromSpec} (${reason}). How should Tracker proceed?`,
				options: JSON.stringify([
					{ label: 'Approve gemini-4-neon:high', effect: 'Run manually on gemini-4-neon:high' },
					{ label: 'Retry current rung', effect: 'Keep current model and relaunch' },
					{ label: 'Close item', effect: 'Stop automatic retries' }
				])
			}
		: { 'note+': note, model: step.toSpec, explicit_model: step.toSpec };
	store.appendLocal({ itemId: item.id, fields });
	appendQuotaEscalation(
		store,
		{
			at: now,
			itemId: item.id,
			runId: run.id,
			fromModel: step.fromSpec,
			toModel: step.toSpec,
			signal: kind,
			reason,
			outcome: step.needsDaniel ? 'needs_daniel' : 'relaunched'
		},
		{ sameModelRetry: Boolean(step.sameModelRetry) }
	);
}
