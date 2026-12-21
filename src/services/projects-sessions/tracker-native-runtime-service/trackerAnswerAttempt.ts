// @harness-uid u_bl6xl2h4a3
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { hubMessageLine } from '../../../utils/projects-sessions/hubSessionMessages';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	isAddressedTrackerCli,
	recordedPaneKey,
	trackerPaneDeliveryAttempt
} from './trackerPaneDeliveryAttempt';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { PendingTrackerAnswer, TrackerAnswerAttempt } from './trackerAnswerDelivery.types';

const localAlertGrace = 2 * 60_000;
const remoteAlertGrace = 10 * 60_000;
export const answerReceiptPrefix = 'Tracker answer ';

export function answerNeedsAlert(
	result: Awaited<ReturnType<typeof submitAnswer>>,
	elapsed: number,
	local: boolean
) {
	if (result) return result === 'failed';
	return elapsed >= (local ? localAlertGrace : remoteAlertGrace);
}

export function answerReceipt(
	store: TrackerPersistenceService,
	{ answer, run }: Pick<TrackerAnswerAttempt, 'answer' | 'run'>,
	state: 'not delivered' | 'delivered'
) {
	const receipt = `${answerReceiptPrefix}${answer.generation} ${state} to ${run.tmux} on ${store.node} (run #${run.id}).`;
	const exists = () =>
		Boolean(
			store.database
				.prepare('SELECT 1 FROM item_notes WHERE item_id = ? AND text = ? LIMIT 1')
				.get(answer.id, receipt)
		);
	return {
		exists,
		record() {
			if (!exists())
				store.appendLocal({ itemId: answer.id, actor: 'Tracker', fields: { 'note+': receipt } });
		}
	};
}

/** Whether this run's pane is a session that may read an answer now. */
function paneMayReceive(run: TrackerAnswerAttempt['run'], answer: PendingTrackerAnswer): boolean {
	const live = run.state === 'running' || run.state === 'observed';
	return live || (run.outcome === 'blocked' && Boolean(answer.retainedPane));
}

/** Retained-pane failures and successor-awaiting blocked runs alert; keep-blocked stays silent. */
export function finishedAnswerAlertable(
	run: TrackerAnswerAttempt['run'],
	answer: PendingTrackerAnswer
): boolean {
	return run.outcome === 'blocked' && (Boolean(answer.retainedPane) || !answer.keepBlocked);
}

/** Receipt a delivered send only if its run may still receive the answer now. */
export function confirmAnswerReceipt(
	store: TrackerPersistenceService,
	runs: TrackerRunReadRepository,
	{ answer, run }: Pick<TrackerAnswerAttempt, 'answer' | 'run'>
) {
	const current = currentRun(runs, run);
	if (current && paneMayReceive(current, answer)) {
		answerReceipt(store, { answer, run }, 'delivered').record();
		return { receipted: true, run };
	}
	return { receipted: false, run: current ?? run };
}

function currentRun(runs: TrackerRunReadRepository, run: TrackerAnswerAttempt['run']) {
	const listed = runs.list({ itemId: run.item_id });
	return listed.find(({ id, node }) => id === run.id && node === run.node);
}

export async function submitAnswer(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	{ answer, run, at }: Pick<TrackerAnswerAttempt, 'answer' | 'run' | 'at'>,
	signal: AbortSignal
) {
	const live = paneMayReceive(run, answer);
	const { tmux, cli, started_at: startedAt } = run;
	if (!live || !tmux || startedAt == null || !driver.deliver || !isAddressedTrackerCli(cli))
		return undefined;
	return trackerPaneDeliveryAttempt(
		store,
		driver.deliver,
		{
			identity: `answer:${answer.generation}:${run.id}`,
			exhausted: answerReceipt(store, { answer, run }, 'not delivered').exists(),
			at,
			session: tmux,
			message: answerPrompt(answer),
			expected: { startedAt, cli, key: recordedPaneKey(store, run.id) }
		},
		signal
	);
}

function answerPrompt({ id, answeredAt, choice, privateReview }: PendingTrackerAnswer) {
	const selected = choice && hubMessageLine(choice.slice(0, 160));
	return (
		`Tracker answer for item ${id} at ${answeredAt}.` +
		(selected ? ` Selected option: ${selected}. ` : ' ') +
		(privateReview
			? `Read the Chief of Staff answer with tracker review ${id} and continue as directed. Handle credentials through the approved private path.`
			: 'Read the current answer on the Tracker item and continue as directed. Handle credentials through the approved private path.')
	);
}
