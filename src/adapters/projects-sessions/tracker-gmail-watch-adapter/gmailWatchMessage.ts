// @harness-uid u_jykyazej2b
import type { InboundWatchEvent } from '../MockInboundWatchAdapter.types';
import type { GmailMessageRecord } from '../TrackerGmailWatchAdapter.types';

import { z } from 'zod';

function mailbox(address: string) {
	const lower = address.toLowerCase();
	const [local, domain] = lower.split('@');
	return domain === 'gmail.com' || domain === 'googlemail.com'
		? local.split('+')[0].replaceAll('.', '') + '@gmail.com'
		: lower;
}

function fromAddress(message: GmailMessageRecord) {
	const headers = message.payload?.headers?.filter((h) => h.name.toLowerCase() === 'from');
	if (headers?.length !== 1) return undefined;
	const from = headers[0].value.trim();
	return (/^[^<>,@\r\n]*<([^<>]+)>$/.exec(from)?.[1] ?? from).toLowerCase();
}

/** Accept one From address only. Never project display names or message content. */
export function toGmailWatchEvent(
	account: string,
	message: GmailMessageRecord
): InboundWatchEvent | undefined {
	const sender = fromAddress(message);
	if (!sender) return undefined;
	if (!z.email().safeParse(sender).success || mailbox(sender) === mailbox(account))
		return undefined;
	if (message.labelIds?.some((label) => label === 'SENT' || label === 'DRAFT')) return undefined;
	const receivedAt = Number(message.internalDate);
	if (!Number.isSafeInteger(receivedAt) || receivedAt <= 0) return undefined;
	return {
		externalEventId: message.id,
		channel: 'gmail',
		account,
		threadId: message.threadId,
		sender,
		body: '',
		receivedAt
	};
}
