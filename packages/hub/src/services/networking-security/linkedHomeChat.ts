// @harness-uid u_sl4rsq3jhi
import { scheduleTarget } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';

/** Whether this computer reported what the write targets: an ask, an item, a run or a reminder. */
export function showsHomeChatTarget(snapshot: OwnerHomeSnapshot, message: HomeChatInput) {
	if (message.kind === 'task-create')
		return !!snapshot.projectDirectory?.some(({ name }) => name === message.project);
	if (message.taskVersion) return showsTask(snapshot, message);
	const scheduled = scheduleTarget(snapshot, message);
	if (scheduled !== undefined) return scheduled;
	// Any computer's Tracker can take a Chief of Staff message; sync carries it to that pane.
	if (message.kind === 'message')
		return (
			message.agentId === 'cos' ||
			snapshot.agents.some(
				(agent) =>
					agent.id === message.agentId &&
					agent.itemId === message.itemId &&
					agent.runId === message.runId
			)
		);
	if (message.kind === 'note')
		return snapshot.agents.some(
			(agent) => agent.id === message.agentId && agent.itemId === message.itemId
		);
	return Boolean(
		snapshot.openAsks?.some(
			(ask) => ask.itemId === message.itemId && ask.question === message.question
		)
	);
}

/** A computer's reply, read as untrusted: anything but a plain outcome is unconfirmed. */
export function homeChatReceipt({ id, kind }: HomeChatInput, value: unknown): HomeChatReceipt {
	const reply = value as Partial<HomeChatReceipt> | null;
	if (kind === 'task-create' && reply?.id !== id) return { id, status: 'unconfirmed' };
	const { status, messageId } = reply ?? {};
	if (status !== 'sent' && status !== 'refused') return { id, status: 'unconfirmed' };
	return typeof messageId === 'string' && /^[0-9a-z]{10}-[0-9a-f]{8}$/.test(messageId)
		? { id, status, messageId }
		: { id, status };
}

function showsTask(snapshot: OwnerHomeSnapshot, message: HomeChatInput) {
	const overview = snapshot.liveOverview;
	const matches = (row: { itemId: string; updatedAt: string; status: string }) =>
		row.itemId === message.itemId &&
		(row.updatedAt === message.taskVersion ||
			(message.kind === 'task-reopen' && row.status === 'done'));
	return Boolean(
		overview?.board?.cards.some(({ row }) => matches(row)) ||
		overview?.projects.some((project) => project.rows.some(matches))
	);
}

/** An undo must go to the computer that acknowledged this completion, even after refresh. */
export function taskUndo() {
	let last: { hostId: string; id: string; itemId: string } | undefined;
	return {
		allows(hostId: string, message: HomeChatInput) {
			return (
				!message.undoOf ||
				(last?.hostId === hostId && last.id === message.undoOf && last.itemId === message.itemId)
			);
		},
		track(hostId: string, message: HomeChatInput, receipt: HomeChatReceipt) {
			if (receipt.status === 'sent' && message.taskVersion)
				last = message.undoOf ? undefined : { hostId, id: message.id, itemId: message.itemId };
			return receipt;
		}
	};
}
