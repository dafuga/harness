// @harness-uid u_sg3zuxiaot
import { hasDeliveryReceipt } from './hubSendCardState';
import type { HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
import type {
	HubReplyArea,
	HubReplyScope,
	HubReplyTask,
	ReplyListSummary,
	ReplyTaskPair,
	ReplyTaskState
} from './hubReplyTasks.types';

/** A list card may offer a quick Send only when the whole body fits in this many lines. */
export const replyListMaxLines = 3;
/** ...and in this many characters. Longer bodies open in the detail view. */
export const replyListMaxChars = 180;

export const replyHelperCopy =
	'Nothing is sent until you tap Send. Review the recipient and confirm before delivery.';

export const replyAreaLabels: Record<HubReplyArea, string> = {
	work: 'Work',
	personal: 'Personal'
};

/** True when the whole body fits on a list card: at most three lines and 180 characters. */
export function replyBodyFits(body: string): boolean {
	return body.split('\n').length <= replyListMaxLines && body.length <= replyListMaxChars;
}

/** The first three lines, cut to 180 characters, always ending with an ellipsis unless the body fits. */
function truncatedPreview(body: string): string {
	const head = body.split('\n').slice(0, replyListMaxLines).join('\n');
	const cut = head.length > replyListMaxChars ? head.slice(0, replyListMaxChars - 1) : head;
	return `${cut.trimEnd()}…`;
}

/** Builds the compact list-card summary for a reply-ready task. */
export function replyListSummary(task: HubReplyTask, draft: HomeOutgoingDraft): ReplyListSummary {
	const fits = replyBodyFits(draft.message.body);
	const sendable =
		draft.status === 'draft' &&
		draft.canSend !== false &&
		['idle', 'failed'].includes(draft.delivery);
	return {
		title: task.title,
		preview: fits ? draft.message.body : truncatedPreview(draft.message.body),
		fitsInListCard: fits,
		showQuickSend: fits && sendable,
		chip: sendable && draft.delivery !== 'failed' ? 'Reply ready' : 'Your move'
	};
}

/** Places a reply task in Needs you while it is a draft, and in Done once it is sent or discarded. */
export function replyTaskColumn(task: HubReplyTask, draft: HomeOutgoingDraft): ReplyTaskState {
	const id = task.id;
	if (hasDeliveryReceipt(draft)) return { id, column: 'done', label: 'Sent' };
	if (draft.status === 'discarded') return { id, column: 'done', label: 'Discarded' };
	return { id, column: 'needs', label: 'Reply ready' };
}

/** Pairs each reply task with the outgoing draft that has the same id. Tasks without a draft are dropped. */
export function pairReplyTasks(
	tasks: readonly HubReplyTask[],
	drafts: readonly HomeOutgoingDraft[]
): ReplyTaskPair[] {
	const byId = new Map(drafts.map((draft) => [draft.id, draft]));
	return tasks.flatMap((task) => {
		const draft = byId.get(task.id);
		return draft ? [{ task, draft }] : [];
	});
}

/** Keeps the pairs in the board scope. Both shows every area. */
export function scopedReplyPairs(
	pairs: readonly ReplyTaskPair[],
	scope: HubReplyScope
): ReplyTaskPair[] {
	if (scope === 'both') return [...pairs];
	return pairs.filter((pair) => pair.task.area === scope);
}

/** The area tag shown on a card. It appears only in Both, where areas mix. */
export function replyAreaTag(task: HubReplyTask, scope: HubReplyScope): string | undefined {
	return scope === 'both' ? replyAreaLabels[task.area] : undefined;
}

/** The button text that opens the agent conversation for this reply. */
export function replyChatLabel(task: HubReplyTask): string {
	return `Open the conversation in the ${task.agent.label} chat`;
}

/** Opens the agent conversation for a reply task with the agent's id. */
export function openReplyChat(task: HubReplyTask, onOpenChat: (agentId: string) => void): void {
	onOpenChat(task.agent.id);
}
