// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type {
	PendingTrackerAnswer,
	TrackerAnswerDeliveryInput
} from './trackerAnswerDelivery.types';
import {
	answerNeedsAlert,
	answerReceipt,
	answerReceiptPrefix,
	confirmAnswerReceipt,
	finishedAnswerAlertable,
	submitAnswer
} from './trackerAnswerAttempt';

const pollInterval = 15_000;
const alertKind = 'answer-delivery';

export function trackerAnswerDelivery(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	now: () => number,
	chiefOfStaff: boolean
) {
	const runs = new TrackerRunReadRepository(store.database, store.node);
	let lastPoll = -Infinity;
	return async (signal: AbortSignal) => {
		const at = now();
		if (at - lastPoll < pollInterval) return;
		lastPoll = at;
		const pending = pendingAnswers(store);
		clearResolvedAnswerAlerts(store, pending);
		for (const answer of pending) {
			signal.throwIfAborted();
			const run = answerRun(runs, answer);
			if (!run || (run.node !== store.node && !chiefOfStaff)) continue;
			await deliverAnswer(store, driver, {
				runs,
				attempt: { answer, run, at, answeredAt: Date.parse(answer.answeredAt) },
				signal
			});
		}
	};
}

export function hasPendingTrackerAnswer(store: TrackerPersistenceService, itemId: string): boolean {
	const [answer] = pendingAnswers(store, itemId);
	if (!answer) return false;
	const runs = new TrackerRunReadRepository(store.database, store.node);
	return answerRun(runs, answer)?.node === store.node;
}

function answerRun(runs: TrackerRunReadRepository, answer: PendingTrackerAnswer) {
	const history = runs.list({ itemId: answer.id }).filter(({ started_at }) => started_at != null);
	const answeredAt = Date.parse(answer.answeredAt);
	return history.some(({ started_at }) => started_at! <= answeredAt) ? history.at(-1) : undefined;
}

/** Read the current answer generation. Replaced and protected answers have nothing to deliver. */
function pendingAnswers(store: TrackerPersistenceService, itemId: string | null = null) {
	return store.database
		.prepare(
			`SELECT i.id, i.chief_answer IS NOT NULL AS privateReview, i.answered_at AS answeredAt, json_extract(i.clocks, '$.answer') AS generation,
				CASE WHEN i.chief_answer IS NULL AND i.answer_option IS NOT NULL AND coalesce(i.confirm,'') <> 'secret'
					AND cast(coalesce(i.sensitive,0) AS INTEGER) = 0 THEN i.answer END AS choice,
				(i.status = 'blocked' AND json_extract(i.clocks,'$.status') >= json_extract(i.clocks,'$.answer'))
					AS keepBlocked,
				(i.status = 'blocked' AND i.resolved = 1 AND i.needs_daniel = 0 AND i.chief_review IS NULL
					AND json_extract(i.clocks,'$.answer') > coalesce(json_extract(i.clocks,'$.status'),''))
					AS retainedPane
			FROM items i
			WHERE i.deleted = 0 AND coalesce(i.kind,'task') = 'task'
				AND (?1 IS NULL OR i.id = ?1)
				AND (coalesce(i.confirm,'') <> 'deploy' OR (
					i.chief_answer IS NOT NULL AND i.needs_daniel = 1 AND i.resolved = 0
				))
				AND (i.status IN ('open','in_progress','blocked') OR (i.status = 'done' AND i.chief_answer IS NOT NULL))
				AND ((i.resolved = 1 AND i.needs_daniel = 0) OR i.chief_answer IS NOT NULL)
				AND i.answered_at IS NOT NULL
				AND json_extract(i.clocks,'$.answer') = json_extract(i.clocks,'$.answered_at')
				AND json_extract(i.clocks,'$.answer') > coalesce(json_extract(i.clocks,'$.question'),'')
				AND NOT EXISTS (SELECT 1 FROM item_notes n WHERE n.item_id = i.id
					AND instr(n.text, 'Tracker answer ') = 1 AND instr(n.text, ?2 || json_extract(i.clocks,'$.answer') || ' delivered to ') = 1)`
		)
		.all(itemId, answerReceiptPrefix) as PendingTrackerAnswer[];
}

function clearResolvedAnswerAlerts(
	store: TrackerPersistenceService,
	pending: PendingTrackerAnswer[]
) {
	const generations = new Map(pending.map(({ id, generation }) => [id, generation]));
	const alerts = Object.entries(readWatchdogAlerts(store));
	const retained = alerts.filter(
		([, alert]) => alert.kind !== alertKind || generations.get(alert.item_id) === alert.identity
	);
	if (alerts.length !== retained.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
}

async function deliverAnswer(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	{ runs, attempt, signal }: TrackerAnswerDeliveryInput
) {
	const { answer, run: attemptRun, at, answeredAt } = attempt;
	const { id, generation } = answer;
	let run = attemptRun;
	const local = run.node === store.node;
	let result = local ? await submitAnswer(store, driver, { answer, run, at }, signal) : undefined;
	if (result === 'delivered') {
		// A run can end while its pane is being typed into: only a still-running or
		// closer-retained pane may be receipted; anything else waits for a successor.
		const confirmed = confirmAnswerReceipt(store, runs, { answer, run });
		if (confirmed.receipted) return;
		run = confirmed.run;
		result = undefined;
	}
	if (run.state === 'finished' && !finishedAnswerAlertable(run, answer)) return;
	if (!answerNeedsAlert(result, at - answeredAt, local)) return;
	if (result === 'failed') answerReceipt(store, { answer, run }, 'not delivered').record();
	recordWatchdogAlert(
		store,
		{
			itemId: id,
			kind: alertKind,
			identity: generation,
			host: run.node,
			session: run.tmux,
			reason:
				result === 'failed'
					? `No confirmation after retrying the answer for item ${id} in run #${run.id} on ${run.node}. Chief of Staff, check the session.`
					: `No delivery receipt for the answer to item ${id} from run #${run.id} on ${run.node}. Chief of Staff, check the session or its relaunch.`
		},
		at
	);
}
