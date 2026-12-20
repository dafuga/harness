// @harness-uid u_vo2z2t2su5
import { z } from 'zod';
import { matchesInboundWatch, matchesWatchAccount } from './MockInboundWatchAdapter';
import type {
	InboundWatchAdapter,
	InboundWatchMatch,
	InboundWatchPollResult
} from './MockInboundWatchAdapter.types';
import { gmailNativeId } from './tracker-gmail-send-adapter/gmailDraftMime';
import { toGmailWatchEvent } from './tracker-gmail-watch-adapter/gmailWatchMessage';
import type {
	GmailHttpFailure,
	GmailMessageRecord,
	TrackerGmailWatchAdapterConfig
} from './TrackerGmailWatchAdapter.types';
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';

const DEFAULT_TIMEOUT_MS = 12_000;
const TOKEN_PATTERN = /^[A-Za-z0-9._~+/=-]{1,4096}$/;
const LABEL_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

function gmailHttpError(status: number, retryAfterMs?: number): GmailHttpFailure {
	return Object.assign(new Error(`Gmail API returned HTTP ${status}`), { status, retryAfterMs });
}

function isGmailHttpFailure(error: unknown): error is GmailHttpFailure {
	return error instanceof Error && typeof (error as Partial<GmailHttpFailure>).status === 'number';
}

function parseRetryAfter(header: string | null): number | undefined {
	if (!header) return undefined;
	const seconds = Number(header);
	return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : undefined;
}

function buildSearchQuery(watch: TrackerWatch): string {
	const parts: string[] = [];
	if (watch.criteria.sender) parts.push(`from:"${watch.criteria.sender.replace(/"/g, '')}"`);
	if (watch.criteria.subject) parts.push(`subject:"${watch.criteria.subject.replace(/"/g, '')}"`);
	return parts.join(' ');
}

/** Read-only Gmail inbound watch adapter using Credential Vault tokenDriver and Gmail REST. */
export class TrackerGmailWatchAdapter implements InboundWatchAdapter {
	readonly channel = 'gmail' as const;
	readonly account: string;
	readonly label?: string;
	private readonly fetcher: typeof fetch;
	private readonly timeoutMs: number;

	constructor(private readonly config: TrackerGmailWatchAdapterConfig) {
		if (!z.email().safeParse(config.account).success)
			throw new TypeError('TrackerGmailWatchAdapter requires a valid email account');
		const label = config.label?.trim();
		if (config.label !== undefined && (!label || !LABEL_PATTERN.test(label)))
			throw new TypeError('TrackerGmailWatchAdapter label must be a valid identifier');
		this.account = config.account;
		this.label = label;
		this.fetcher = config.fetcher ?? fetch;
		this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	}

	async poll(
		watches: readonly TrackerWatch[],
		parentSignal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		const eligible = watches.filter(
			(w) =>
				w.state === 'active' &&
				w.channel === 'gmail' &&
				matchesWatchAccount(w.account, this.account, this.label)
		);
		if (!eligible.length) return { events: [], cursors: {} };
		const timeout = AbortSignal.timeout(this.timeoutMs);
		const signal = parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout;
		try {
			const token = (await this.config.readAccessToken(signal)).trim();
			if (!TOKEN_PATTERN.test(token))
				return {
					events: [],
					cursors: {},
					error: { retryable: false, message: 'Invalid Gmail token' }
				};
			return await this.pollEligible(eligible, token, signal);
		} catch (error) {
			return toErrorResult(error);
		}
	}

	private async pollEligible(
		watches: readonly TrackerWatch[],
		token: string,
		signal: AbortSignal
	): Promise<InboundWatchPollResult> {
		const root = `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(this.config.account)}`;
		const headers = { authorization: `Bearer ${token}` };
		const events: InboundWatchMatch[] = [];
		const cursors: Record<string, string> = {};
		for (const watch of watches) {
			try {
				const messages = await this.fetchMessages(watch, root, headers, signal);
				collectMatches({ account: this.account, label: this.label }, watch, messages, {
					events,
					cursors
				});
			} catch (error) {
				if (isGmailHttpFailure(error) && error.status === 404) continue;
				throw error;
			}
		}
		return { events, cursors };
	}

	private async fetchMessages(
		watch: TrackerWatch,
		root: string,
		headers: Record<string, string>,
		signal: AbortSignal
	): Promise<GmailMessageRecord[]> {
		if (watch.criteria.threadId && gmailNativeId(watch.criteria.threadId)) {
			const data = (await this.getJson(
				`${root}/threads/${watch.criteria.threadId}?format=full`,
				headers,
				signal
			)) as { messages?: GmailMessageRecord[] };
			return data.messages ?? [];
		}
		const q = buildSearchQuery(watch);
		if (!q) return [];
		const list = (await this.getJson(
			`${root}/messages?${new URLSearchParams({ q, maxResults: '10' })}`,
			headers,
			signal
		)) as { messages?: Array<{ id: string }> };
		const records: GmailMessageRecord[] = [];
		for (const ref of list.messages ?? []) {
			if (!gmailNativeId(ref.id)) continue;
			records.push(
				(await this.getJson(
					`${root}/messages/${ref.id}?format=full`,
					headers,
					signal
				)) as GmailMessageRecord
			);
		}
		return records;
	}

	private async getJson(
		url: string,
		headers: Record<string, string>,
		signal: AbortSignal
	): Promise<unknown> {
		const response = await this.fetcher(url, { headers, signal, redirect: 'error' });
		if (!response.ok) {
			await response.body?.cancel();
			throw gmailHttpError(response.status, parseRetryAfter(response.headers.get('retry-after')));
		}
		return response.json();
	}
}

function collectMatches(
	mailbox: { account: string; label?: string },
	watch: TrackerWatch,
	messages: readonly GmailMessageRecord[],
	out: { events: InboundWatchMatch[]; cursors: Record<string, string> }
): void {
	for (const message of messages) {
		const event = toGmailWatchEvent(mailbox.account, message, mailbox.label);
		if (!matchesInboundWatch(watch, event)) continue;
		const redacted = redactInboundWatchSummary({
			channel: 'gmail',
			account: mailbox.account,
			sender: event.sender,
			receivedAt: event.receivedAt,
			subject: event.subject,
			body: event.body
		});
		out.events.push({ watchId: watch.id, event, redacted });
		out.cursors[watch.id] = event.externalEventId;
	}
}

function toErrorResult(error: unknown): InboundWatchPollResult {
	if (isGmailHttpFailure(error)) {
		const retryable = error.status === 429 || error.status >= 500;
		return {
			events: [],
			cursors: {},
			retryAfterMs: error.retryAfterMs,
			error: { retryable, message: error.message }
		};
	}
	const message = error instanceof Error ? error.message : String(error);
	return { events: [], cursors: {}, error: { retryable: true, message } };
}
