// @harness-uid u_hsyfpu5tqc
import type {
	HubMessageEvent,
	HubMessageTarget,
	HubThreadMessage,
	HubThreadNote
} from './hubSessionMessages.types';
export type * from './hubSessionMessages.types';

/** A message id names its thread item, so a reply needs nothing else: `<item id>-<8 hex>`. */
export const hubMessageIdPattern = /^([0-9a-z]{10})-([0-9a-f]{8})$/;
const id = '([0-9a-z]{10}-[0-9a-f]{8})';
const sent = new RegExp(
	`^Hub message ${id} to (Chief of Staff|run ([^\\s#]+)#(\\d+)|chat ([^\\s:]+)): `
);
const delivered = new RegExp(`^Hub message ${id} delivered to (\\S+)(?: as (\\S+))?$`);
const waiting = new RegExp(`^Hub message ${id} waiting: `);
const refused = new RegExp(`^Hub message ${id} not delivered: `);
const reply = new RegExp(`^Reply to Hub message ${id}: `);
const unsafe = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+/gu;

/** One line without control characters: the only text a pane is ever given. */
export function hubMessageLine(text: string): string {
	return text.replace(unsafe, ' ').replace(/ {2,}/g, ' ').trim();
}

export function hubMessageId(itemId: string, uuid: string): string | null {
	const tail = uuid.replace(/-/g, '').slice(0, 8).toLowerCase();
	const value = `${itemId}-${tail}`;
	return hubMessageIdPattern.test(value) ? value : null;
}

export function hubMessageItem(messageId: string): string | null {
	return hubMessageIdPattern.exec(messageId)?.[1] ?? null;
}

export function hubMessageTargetLabel(target: HubMessageTarget): string {
	if (target.kind === 'cos') return 'Chief of Staff';
	if (target.kind === 'chat') return `chat ${target.sessionId}`;
	return `run ${target.node}#${target.runId}`;
}

export function formatHubMessageNote(messageId: string, target: HubMessageTarget, text: string) {
	return `Hub message ${messageId} to ${hubMessageTargetLabel(target)}: ${hubMessageLine(text)}`;
}

/** `attempt` is the delivery's idempotency id when it went through a notification channel. */
export function formatHubDeliveredNote(messageId: string, session: string, attempt?: string) {
	return `Hub message ${messageId} delivered to ${session}${attempt ? ` as ${attempt}` : ''}`;
}

/** Still stored, with the reason it could not be delivered yet; delivery keeps retrying. */
export function formatHubWaitingNote(messageId: string, reason: string) {
	return `Hub message ${messageId} waiting: ${hubMessageLine(reason)}`;
}

export function formatHubRefusedNote(messageId: string, reason: string) {
	return `Hub message ${messageId} not delivered: ${hubMessageLine(reason)}`;
}

export function formatHubReplyNote(messageId: string, text: string) {
	return `Reply to Hub message ${messageId}: ${hubMessageLine(text)}`;
}

/**
 * What the session sees typed into its prompt. It never starts with a slash or `!`, so it can
 * only be read as a message, and it says exactly how to answer.
 */
export function hubPaneMessage(messageId: string, text: string): string {
	return hubMessageLine(
		`Message from Daniel via Hub (${messageId}): ${text} -- Reply to Daniel in the Hub with: ` +
			`tracker reply ${messageId} "<your reply>"`
	);
}

/** Reads one Tracker note as a Hub message event, or null for any other note. */
export function parseHubMessageNote(text: string): HubMessageEvent | null {
	const message = sent.exec(text);
	if (message) {
		const [head, messageId, , node, run, chatId] = message;
		const target = parsedMessageTarget(node, run, chatId);
		return { type: 'message', id: messageId, target, text: text.slice(head.length) };
	}
	const done = delivered.exec(text);
	if (done)
		return {
			type: 'delivered',
			id: done[1],
			session: done[2],
			...(done[3] && { attempt: done[3] })
		};
	const wait = waiting.exec(text);
	if (wait) return { type: 'waiting', id: wait[1], reason: text.slice(wait[0].length) };
	const refusal = refused.exec(text);
	if (refusal) return { type: 'refused', id: refusal[1], reason: text.slice(refusal[0].length) };
	const answer = reply.exec(text);
	if (answer) return { type: 'reply', id: answer[1], text: text.slice(answer[0].length) };
	return null;
}

function parsedMessageTarget(
	node: string | undefined,
	run: string | undefined,
	chatId: string | undefined
): HubMessageTarget {
	if (chatId) return { kind: 'chat', sessionId: chatId };
	if (node) return { kind: 'run', node, runId: Number(run) };
	return { kind: 'cos' };
}

/** Folds an item's notes, oldest first, into its Hub messages with their receipts and replies. */
export function hubSessionMessages(notes: readonly HubThreadNote[]): HubThreadMessage[] {
	const messages = new Map<string, HubThreadMessage>();
	for (const note of notes) {
		const event = parseHubMessageNote(note.text);
		if (!event) continue;
		if (event.type === 'message') {
			if (!messages.has(event.id))
				messages.set(event.id, {
					id: event.id,
					target: event.target,
					text: event.text,
					at: note.at,
					status: 'stored',
					replies: []
				});
			continue;
		}
		const message = messages.get(event.id);
		if (message) applyEvent(message, event, note.at);
	}
	return [...messages.values()];
}

function applyEvent(message: HubThreadMessage, event: HubMessageEvent, at: string) {
	if (event.type === 'delivered' && message.status === 'stored') {
		message.status = 'delivered';
		message.session = event.session;
		message.deliveredAt = at;
		delete message.reason;
		if (event.attempt) message.attempt = event.attempt;
	} else if (event.type === 'waiting' && message.status === 'stored') {
		message.reason = event.reason;
	} else if (event.type === 'refused' && message.status === 'stored') {
		message.status = 'refused';
		message.reason = event.reason;
	} else if (event.type === 'reply') {
		message.replies.push({ text: event.text, at });
		if (message.status !== 'refused') message.status = 'acknowledged';
	}
}
