// @harness-uid u_bl6xl2h4a3
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { WatchdogPaneService } from '../WatchdogPaneService';
import { paneBackgroundWork } from '../watchdog-pane-service/paneBackgroundWork';
import { activeWatchdogItem, paneNudgeKey } from './trackerHostWatchdogState';
import type { IdleDecision } from '../WatchdogIdleService.types';
import type { WatchdogPane, WatchdogRun, WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { sessionHealthInterval } from './trackerSessionHealth';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

const nudge =
	'Continue the current task. Flag only true blockers on the Tracker item and keep working on everything else.';
const panes = new WatchdogPaneService();
const resumeGrace = 15 * 60_000;
const unblockNote = /^unblocked(?::|$)/;
const completedCheck =
	/^Shared check (?:passed|failed|blocked|cancelled) on \S+ for [a-f0-9]{40} \(request [a-f0-9-]{36}\)\./;

/** Use item notes so either host can observe a dependency or shared check finishing. */
export async function resumeIdleSessions(
	{
		store,
		driver,
		items
	}: {
		store: TrackerPersistenceService;
		driver: TrackerWatchdogPort;
		items: TrackerItemReadRepository;
	},
	snapshot: WatchdogScan,
	handled: Set<string>,
	signal: AbortSignal
) {
	for (const run of snapshot.runs) {
		signal.throwIfAborted();
		const pane = snapshot.panes.find((candidate) => panes.matchesRun(candidate, run));
		if (!pane || handled.has(pane.key) || !canResumePane(pane, run)) continue;
		const note = resumeNote(snapshot, run, pane);
		if (!note) continue;
		const item = activeWatchdogItem(items, run.itemId);
		if (item?.status !== 'in_progress' || trackerStoredSchedulingHold(item, snapshot.now)) continue;
		if (await resumePane({ store, driver, now: snapshot.now }, { pane, run, note }, signal))
			handled.add(pane.key);
	}
}

function canResumePane(pane: WatchdogPane, run: WatchdogRun) {
	return panes.idlePrompt(pane) === run.cli && !paneBackgroundWork(pane);
}

function resumeNote(snapshot: WatchdogScan, run: WatchdogRun, pane: WatchdogPane) {
	const row = snapshot.items.find(({ id }) => id === run.itemId);
	if (row?.status !== 'in_progress' || (row.needsDaniel && !row.resolved)) return undefined;
	const since = Math.max(run.startedAt ?? 0, run.resumedAt ?? 0, pane.createdAt);
	return row.notes
		?.filter(
			({ at, text }) =>
				at >= since &&
				snapshot.now - at <= 2 * resumeGrace &&
				(unblockNote.test(text) || completedCheck.test(text))
		)
		.at(-1);
}

async function resumePane(
	{
		store,
		driver,
		now
	}: {
		store: TrackerPersistenceService;
		driver: TrackerWatchdogPort;
		now: number;
	},
	{
		pane,
		run,
		note
	}: {
		pane: WatchdogPane;
		run: WatchdogRun;
		note: NonNullable<ReturnType<typeof resumeNote>>;
	},
	signal: AbortSignal
) {
	const { itemId: id, cli } = run;
	const unblocked = unblockNote.test(note.text);
	const key = `${paneNudgeKey(pane)}:resume`;
	const marker = `${note.at}:${unblocked ? 'unblocked' : 'check'}`;
	if (unblocked && now - Math.max(note.at, pane.activity) > resumeGrace) {
		recordWatchdogAlert(
			store,
			{
				itemId: id,
				kind: 'idle',
				identity: `${pane.key}:${marker}`,
				session: pane.name,
				reason: `Session ${pane.name} is still idle more than 15 minutes after unblocking.`
			},
			now
		);
		return true;
	}
	if (store.getMeta(key) === marker) return unblocked;
	const update = unblocked
		? `Tracker unblocked item ${id}`
		: `Shared check finished for Tracker item ${id}`;
	const message = `${update}. Read the latest Tracker note and continue the task.`;
	if (await driver.nudge({ pane, cli, message, id: `${key}:${marker}`, itemId: id }, signal)) {
		store.writeMeta({ [key]: marker });
		store.appendLocal({
			itemId: id,
			fields: { 'note+': `${update}. Resume prompt delivered to ${pane.name}.` }
		});
	}
	return true;
}

export async function applyIdleDecision(
	{
		store,
		driver,
		snapshot,
		settles
	}: {
		store: TrackerPersistenceService;
		driver: TrackerWatchdogPort;
		snapshot: WatchdogScan;
		/** The launcher finishes its own quiet runs, so nobody has to inspect them. */
		settles?: boolean;
	},
	{ decision, pane }: { decision: IdleDecision; pane: WatchdogPane },
	signal: AbortSignal
): Promise<void> {
	signal.throwIfAborted();
	const key = paneNudgeKey(pane);
	const previous = Number(store.getMeta(key) ?? 0);
	if (previous && snapshot.now - previous < sessionHealthInterval) return;
	if (settles && leftToLauncher(decision, pane, previous)) return;
	const alert = { itemId: decision.id, kind: 'idle', identity: pane.key, session: pane.name };
	if (decision.action === 'alert' || previous) {
		const reason =
			decision.reason ?? `Session ${pane.name} is idle again after a watchdog check-in.`;
		recordWatchdogAlert(store, { ...alert, reason }, snapshot.now);
		return;
	}
	// A lost acknowledgement must not send the same input twice.
	store.writeMeta({ [key]: String(snapshot.now) });
	const { name, activity, createdAt, x, y } = pane;
	const sent = await driver.nudge(
		{
			id: key,
			itemId: decision.id,
			cli: decision.cli,
			message: nudge,
			pane: { key: pane.key, name, activity, createdAt, x, y }
		},
		signal
	);
	if (sent) {
		store.appendLocal({
			itemId: decision.id,
			fields: { 'note+': `watchdog nudge 1/1 sent to ${pane.name} on ${store.node}` }
		});
	} else {
		const reason = `Could not verify submission of the watchdog check-in in ${pane.name}.`;
		recordWatchdogAlert(store, { ...alert, reason }, snapshot.now);
	}
}

/** A launcher run that stays quiet after its check-in is finished by the final-report rule. */
function leftToLauncher(decision: IdleDecision, pane: WatchdogPane, previous: number): boolean {
	const launched = pane.runnerSocket && decision.runId !== null && !decision.reason;
	return launched && Boolean(previous || decision.action === 'alert');
}
