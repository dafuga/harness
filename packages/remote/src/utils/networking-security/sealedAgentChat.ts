// @harness-uid u_tmwnecp7dj
import type { ScopeKeys } from '../../models/networking-security/Sealed.types';
import { SealedError } from '../../models/networking-security/SealedError';
import { fromBase64Url, toBase64Url } from './remoteBytes';
import { openSealedRecord, sealedRecord } from './sealedRecord';
import { sealedObjectId } from './sealedScopeKeys';
import type {
	AgentChatMessage,
	AgentChatPayload,
	SealedAgentChatMessage
} from './sealedAgentChat.types';

const messageKind = 'agent-chat-message';
const maxEnvelopeLength = 180_000;
const textLimit = 4_000;
const textKinds = new Set(['you', 'agent', 'blocked', 'finished', 'divider']);

export async function sealedAgentChatId(keys: ScopeKeys, conversation: string): Promise<string> {
	assertIdentifier(conversation);
	return toBase64Url(await sealedObjectId(keys, 'agent-chat', conversation));
}

/** Seals a Daniel-facing message. The same logical chat and message retain their opaque ids. */
export async function sealedAgentChat(
	keys: ScopeKeys,
	chatId: string,
	message: AgentChatMessage
): Promise<SealedAgentChatMessage> {
	assertOpaqueId(chatId);
	assertMessage(message);
	const objectId = await messageObjectId(keys, chatId, message.messageId);
	const payload: AgentChatPayload = {
		kind: messageKind,
		version: 1,
		chatId,
		messageId: message.messageId,
		at: message.at,
		recipientDevice: message.recipientDevice,
		content: messageContent(message.content)
	};
	const envelope = await sealedRecord(keys, { objectId, revision: 1n }, payload);
	return { chatId, id: toBase64Url(objectId), envelope: toBase64Url(envelope) };
}

/** Opens a message only when its authenticated content agrees with the requested chat and id. */
export async function openSealedAgentChat(
	keys: ScopeKeys,
	chatId: string,
	record: SealedAgentChatMessage
): Promise<AgentChatMessage> {
	assertOpaqueId(chatId);
	if (record.chatId !== chatId || record.envelope.length > maxEnvelopeLength)
		throw new SealedError('Chat message routing is invalid.');
	const { header, value } = await openSealedRecord<AgentChatPayload>(
		keys,
		fromBase64Url(record.envelope)
	);
	const { messageId, at, content, recipientDevice } = chatPayload(value, chatId);
	const expectedId = toBase64Url(await messageObjectId(keys, chatId, messageId));
	if (
		header.revision !== 1n ||
		expectedId !== record.id ||
		record.id !== toBase64Url(header.objectId)
	)
		throw new SealedError('Chat message id does not match the authenticated payload.');
	const message = {
		messageId,
		at,
		content,
		...(recipientDevice !== undefined && { recipientDevice })
	};
	assertMessage(message);
	return { ...message, content: messageContent(content) };
}

function chatPayload(value: AgentChatPayload, chatId: string): AgentChatPayload {
	if (!value || value.kind !== messageKind || value.version !== 1 || value.chatId !== chatId)
		throw new SealedError('Chat message payload does not match this chat.');
	return value;
}

function messageObjectId(keys: ScopeKeys, chatId: string, messageId: string): Promise<Uint8Array> {
	assertIdentifier(messageId);
	return sealedObjectId(keys, messageKind, chatId + ':' + messageId);
}

function assertIdentifier(value: unknown): void {
	if (typeof value !== 'string' || !/^[A-Za-z0-9_.:-]{1,192}$/.test(value))
		throw new SealedError('Chat identifier is invalid.');
}

function assertOpaqueId(value: string): void {
	if (!/^[A-Za-z0-9_-]{43}$/.test(value) || toBase64Url(fromBase64Url(value)) !== value)
		throw new SealedError('Opaque chat identifier is invalid.');
}

function isCount(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isText(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0 && value.length <= textLimit;
}

function isChoice(choice: unknown): boolean {
	if (!choice || typeof choice !== 'object') return false;
	const option = choice as Record<string, unknown>;
	return (
		typeof option.id === 'string' &&
		/^[A-Za-z0-9_.:-]{1,192}$/.test(option.id) &&
		isText(option.label)
	);
}

function messageContent(content: AgentChatMessage['content']): AgentChatMessage['content'] {
	if (content.kind === 'work') {
		const { kind, durationMs, reads, edits, commands, searches } = content;
		return { kind, durationMs, reads, edits, commands, searches };
	}
	if (content.kind === 'question') {
		const { kind, text, choices } = content;
		return { kind, text, choices: choices.map(({ id, label }) => ({ id, label })) };
	}
	return { kind: content.kind, text: content.text };
}

function assertMessage(message: AgentChatMessage): void {
	if (!message || !isCount(message.at) || !isContent(message.content))
		throw new SealedError('Chat message is invalid.');
	assertIdentifier(message.messageId);
	if (
		message.recipientDevice !== undefined &&
		(message.content.kind !== 'you' || !/^[A-Za-z0-9_-]{22}$/.test(message.recipientDevice))
	)
		throw new SealedError('Chat recipient is invalid.');
}

function isContent(content: AgentChatMessage['content']): boolean {
	if (!content || typeof content !== 'object') return false;
	if (content.kind === 'work')
		return [
			content.durationMs,
			content.reads,
			content.edits,
			content.commands,
			content.searches
		].every(isCount);
	if (content.kind === 'question') return isQuestion(content);
	return textKinds.has(content.kind) && 'text' in content && isText(content.text);
}

function isQuestion(content: Extract<AgentChatMessage['content'], { kind: 'question' }>): boolean {
	const { text, choices } = content;
	return (
		isText(text) &&
		Array.isArray(choices) &&
		choices.length >= 2 &&
		choices.length <= 4 &&
		choices.every(isChoice) &&
		new Set(choices.map(({ id }) => id)).size === choices.length
	);
}
