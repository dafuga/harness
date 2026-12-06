// @harness-uid u_vcjvsqfjek
import type { ScopeKeys } from '../../models/networking-security/Sealed.types';
import { SealedError } from '../../models/networking-security/SealedError';
import { fromBase64Url, toBase64Url } from './remoteBytes';
import { sealedAgentChatId } from './sealedAgentChat';
import type { AgentChatThread, SealedAgentChatThread } from './sealedAgentChatThread.types';
import { openSealedRecord, sealedRecord } from './sealedRecord';

const threadKind = 'agent-chat-thread';
const maxEnvelopeLength = 6_000;
const maxLabelLength = 120;

function label(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0 && value.length <= maxLabelLength;
}

function threadContent(thread: AgentChatThread): AgentChatThread {
	const { conversation, title, project, computer, targetDevice } = thread;
	if (
		!label(title) ||
		(project !== undefined && !label(project)) ||
		(computer !== undefined && !label(computer)) ||
		(targetDevice !== undefined && !/^[A-Za-z0-9_-]{22}$/.test(targetDevice))
	)
		throw new SealedError('Chat summary is invalid.');
	return { conversation, title, project, computer, targetDevice };
}

/** Encrypts the summary against the chat's stable, opaque object id. */
export async function sealedAgentChatThread(
	keys: ScopeKeys,
	thread: AgentChatThread,
	revision: number
): Promise<SealedAgentChatThread> {
	if (!Number.isSafeInteger(revision) || revision < 1)
		throw new SealedError('Chat summary revision is invalid.');
	const value = threadContent(thread);
	const chatId = await sealedAgentChatId(keys, value.conversation);
	const envelope = await sealedRecord(
		keys,
		{ objectId: fromBase64Url(chatId), revision: BigInt(revision) },
		{ kind: threadKind, version: 1, ...value }
	);
	return { chatId, revision, envelope: toBase64Url(envelope) };
}

/** Authenticates the summary and checks its logical conversation derives this opaque id. */
export async function openSealedAgentChatThread(
	keys: ScopeKeys,
	sealed: SealedAgentChatThread
): Promise<AgentChatThread> {
	if (
		!Number.isSafeInteger(sealed.revision) ||
		sealed.revision < 1 ||
		sealed.envelope.length > maxEnvelopeLength
	)
		throw new SealedError('Chat summary routing is invalid.');
	const { header, value } = await openSealedRecord<
		AgentChatThread & { kind: string; version: number }
	>(keys, fromBase64Url(sealed.envelope));
	if (
		!value ||
		value.kind !== threadKind ||
		value.version !== 1 ||
		header.revision !== BigInt(sealed.revision) ||
		toBase64Url(header.objectId) !== sealed.chatId
	)
		throw new SealedError('Chat summary does not match its routing.');
	const thread = threadContent(value);
	if ((await sealedAgentChatId(keys, thread.conversation)) !== sealed.chatId)
		throw new SealedError('Chat summary does not match its conversation.');
	return thread;
}
