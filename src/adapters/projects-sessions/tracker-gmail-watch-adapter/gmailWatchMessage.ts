// @harness-uid u_jykyazej2b
import type { InboundWatchEvent } from '../MockInboundWatchAdapter.types';
import type { GmailMessageRecord, GmailPayloadPart } from '../TrackerGmailWatchAdapter.types';

function headerValue(
	headers: ReadonlyArray<{ name: string; value: string }> | undefined,
	name: string
): string {
	const target = name.toLowerCase();
	return headers?.find((h) => h.name.toLowerCase() === target)?.value ?? '';
}

function decodeBase64Url(data?: string): string {
	if (!data) return '';
	try {
		return Buffer.from(data, 'base64url').toString('utf8');
	} catch {
		return '';
	}
}

function findPartBody(parts: readonly GmailPayloadPart[] | undefined, mime: string): string {
	if (!parts) return '';
	for (const part of parts) {
		if (part.mimeType?.toLowerCase() === mime && part.body?.data) {
			return decodeBase64Url(part.body.data);
		}
		const nested = findPartBody(part.parts, mime);
		if (nested) return nested;
	}
	return '';
}

/** Strips Gmail quoted reply chains (`gmail_quote`, `On ... wrote:`, and `>` lines). */
export function stripQuotedReplyChain(text: string): string {
	const withoutHtmlQuote = text.replace(
		/<div[^>]*class=["'][^"']*gmail_quote[^"']*["'][\s\S]*$/i,
		''
	);
	const lines = withoutHtmlQuote.replace(/\r\n?/g, '\n').split('\n');
	const kept: string[] = [];
	for (const line of lines) {
		if (/^On .+ wrote:\s*$/i.test(line.trim())) break;
		if (line.trimStart().startsWith('>')) continue;
		kept.push(line);
	}
	return kept.join('\n').trim();
}

function extractBody(message: GmailMessageRecord): string {
	const payload = message.payload;
	const candidates = [
		findPartBody(payload?.parts, 'text/plain'),
		decodeBase64Url(payload?.body?.data),
		findPartBody(payload?.parts, 'text/html'),
		message.snippet ?? ''
	];
	const raw = candidates.find((text) => text.length > 0) ?? '';
	return stripQuotedReplyChain(raw);
}

function isSelfSender(from: string, account: string): boolean {
	const match = /<([^>]+)>/.exec(from);
	const address = (match ? match[1] : from).trim().toLowerCase();
	return address === account.trim().toLowerCase();
}

/** Converts a Gmail API message into an InboundWatchEvent, marking self-sent and drafts. */
export function toGmailWatchEvent(
	account: string,
	message: GmailMessageRecord,
	label?: string
): InboundWatchEvent {
	const labels = new Set(message.labelIds ?? []);
	const from = headerValue(message.payload?.headers, 'From');
	const subject = headerValue(message.payload?.headers, 'Subject') || undefined;
	const selfSent = labels.has('SENT') || isSelfSender(from, account);
	const parsedDate = Number(message.internalDate);
	const receivedAt = Number.isFinite(parsedDate) && parsedDate > 0 ? parsedDate : Date.now();
	return {
		externalEventId: message.id,
		channel: 'gmail',
		account,
		...(label && { accountLabel: label }),
		threadId: message.threadId,
		sender: from || 'unknown',
		subject,
		body: extractBody(message),
		receivedAt,
		outbound: selfSent,
		draft: labels.has('DRAFT')
	};
}
