// @harness-uid u_vo2z2t2su5
import { z } from 'zod';
import { matchesInboundWatch } from './MockInboundWatchAdapter';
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

function eligibleWatch(watch: TrackerWatch, config: TrackerGmailWatchAdapterConfig) {
	const { threadId, sender } = watch.criteria;
	return (
		watch.state === 'active' &&
		watch.channel === 'gmail' &&
		watch.account.toLowerCase() === config.account.toLowerCase() &&
		Object.keys(watch.criteria).every((key) => key === 'sender' || key === 'threadId') &&
		!!threadId &&
		gmailNativeId(threadId) &&
		z.email().safeParse(sender).success &&
		config.isActive(watch.id, threadId)
	);
}

/** Read-only Gmail inbound watch adapter using Credential Vault tokenDriver and Gmail REST. */
export class TrackerGmailWatchAdapter implements InboundWatchAdapter {
	readonly channel = 'gmail' as const;
	private readonly fetcher: typeof fetch;
	private readonly timeoutMs: number;

	constructor(private readonly config: TrackerGmailWatchAdapterConfig) {
		if (!z.email().safeParse(config.account).success)
			throw new TypeError('TrackerGmailWatchAdapter requires a valid email account');
		this.fetcher = config.fetcher ?? fetch;
		this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	}

	async poll(
		watches: readonly TrackerWatch[],
		parentSignal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		const eligible = watches.filter((w) => eligibleWatch(w, this.config));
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
			signal.throwIfAborted();
			if (!eligibleWatch(watch, this.config)) continue;
			const threadId = watch.criteria.threadId!;
			const params = new URLSearchParams({
				format: 'metadata',
				metadataHeaders: 'From',
				fields: 'messages(id,threadId,labelIds,internalDate,payload/headers)'
			});
			const response = await this.fetcher(root + '/threads/' + threadId + '?' + params, {
				method: 'GET',
				headers,
				signal,
				redirect: 'error'
			});
			if (!response.ok) {
				await response.body?.cancel();
				throw gmailHttpError(response.status, parseRetryAfter(response.headers.get('retry-after')));
			}
			const data = (await response.json()) as { messages: GmailMessageRecord[] };
			signal.throwIfAborted();
			if (!eligibleWatch(watch, this.config)) continue;
			collectMatches(this.config.account, watch, data.messages, { events, cursors });
		}
		return { events, cursors };
	}
}

function collectMatches(
	account: string,
	watch: TrackerWatch,
	messages: readonly GmailMessageRecord[],
	out: { events: InboundWatchMatch[]; cursors: Record<string, string> }
): void {
	if (
		!Array.isArray(messages) ||
		messages.some(
			(m) =>
				typeof m.id !== 'string' || !gmailNativeId(m.id) || m.threadId !== watch.criteria.threadId
		)
	)
		throw new TypeError('Invalid thread metadata');
	// First successful read is a baseline, including drafts and non-peer messages.
	const cursor = watch.cursor;
	if (!cursor?.startsWith('ids:')) {
		out.cursors[watch.id] = 'ids:' + JSON.stringify(messages.map((m) => m.id));
		return;
	}
	const baseline = new Set<string>(JSON.parse(cursor.slice(4)));
	out.cursors[watch.id] = cursor;
	for (const message of messages) {
		if (baseline.has(message.id)) continue;
		const event = toGmailWatchEvent(account, message);
		if (
			event?.sender !== watch.criteria.sender!.toLowerCase() ||
			!matchesInboundWatch(watch, event)
		)
			continue;
		const redacted = redactInboundWatchSummary(event);
		out.events.push({ watchId: watch.id, event, redacted });
	}
}

function toErrorResult(error: unknown): InboundWatchPollResult {
	if (isGmailHttpFailure(error)) {
		const retryable = error.status === 429 || error.status >= 500;
		return {
			events: [],
			cursors: {},
			retryAfterMs: error.retryAfterMs,
			error: { retryable, message: `Gmail API returned HTTP ${error.status}` }
		};
	}
	const message = 'Gmail metadata unavailable';
	return { events: [], cursors: {}, error: { retryable: true, message } };
}
