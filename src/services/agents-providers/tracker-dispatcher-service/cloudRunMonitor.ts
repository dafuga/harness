// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchEvent,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { completeRun } from './runMonitor';
import { failRun, finishRun, recordRun } from './runReceipt';

export function monitorCloudOutcome(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision | undefined {
	if (!event.cloudOutcome) return undefined;
	const updatedRun = withCloudIdentity(run, event);
	const note = cloudSummaryNote(updatedRun, event);
	if (event.cloudOutcome === 'done')
		return completeCloudRun(snapshot, updatedRun, event, { now: clock.now, note });
	if (event.cloudOutcome === 'blocked')
		return blockCloudRun(updatedRun, event, { now: clock.now, note });
	return failCloudRun(snapshot, updatedRun, event, { clock, note });
}

function withCloudIdentity(
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>
): TrackerRunReceipt {
	return {
		...run,
		...(event.cloudSessionId && { cloud_session_id: event.cloudSessionId }),
		...(event.cloudUrl && { cloud_url: event.cloudUrl })
	};
}

function completeCloudRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	{ now, note }: { now: number; note?: string }
): TrackerDispatchDecision {
	const done = completeRun(snapshot, run, { now, usage: event.usage });
	return {
		...done,
		writes: { ...done.writes, item: { status: 'done', ...(note && { appendNote: note }) } }
	};
}

function blockCloudRun(
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	{ now, note }: { now: number; note?: string }
): TrackerDispatchDecision {
	const reason = event.cloudReason ?? 'cloud session reported blocked';
	return recordRun(finishRun(run, { outcome: 'blocked', reason, now, usage: event.usage }), {
		status: 'blocked',
		blockedReason: reason,
		...(note && { appendNote: note })
	});
}

function failCloudRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	{ clock, note }: { clock: { policy: TrackerDispatchPolicy; now: number }; note?: string }
): TrackerDispatchDecision {
	const reason = event.cloudReason ?? event.diagnostic ?? 'cloud session failed';
	const failed = failRun(
		snapshot,
		run,
		{ outcome: 'failed', reason, exitCode: event.exitCode, usage: event.usage },
		clock
	);
	return note
		? { ...failed, writes: { ...failed.writes, item: { ...failed.writes?.item, appendNote: note } } }
		: failed;
}

function cloudSummaryNote(
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>
) {
	const summary = event.cloudSummary?.trim();
	if (!summary) return undefined;
	const ref = event.cloudUrl ?? run.cloud_url ?? event.cloudSessionId ?? run.cloud_session_id;
	return ref ? `Cloud session ${ref}: ${summary}` : `Cloud session summary: ${summary}`;
}
