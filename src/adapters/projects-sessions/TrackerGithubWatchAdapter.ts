// @harness-uid u_2n76neamq7
import { z } from 'zod';
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { githubAccountLogin } from '../../services/projects-sessions/tracker-adapter-poll-service/githubIntakeRecord';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';
import { matchesInboundWatch } from './MockInboundWatchAdapter';
import type {
	InboundWatchAdapter,
	InboundWatchMatch,
	InboundWatchPollResult
} from './MockInboundWatchAdapter.types';
import type { TrackerGithubWatchAdapterConfig } from './TrackerGithubWatchAdapter.types';

const feeds = ['issuecomment', 'discussion_r', 'pullrequestreview'] as const;
const replySchema = z.object({
	id: z.int().positive(),
	user: z
		.object({ login: z.string().regex(/^[a-z0-9-]+(?:\[bot\])?$/i), type: z.string().optional() })
		.nullable(),
	body: z.string().nullish(),
	created_at: z.string().optional(),
	submitted_at: z.string().nullish(),
	state: z.string().optional()
});
const cursorSchema = z.object({
	seen: z.array(z.string()),
	pages: z.record(
		z.string(),
		z.object({ etag: z.string().regex(/^(?:W\/)?"[\x21\x23-\x7e]*"$/), next: z.boolean() })
	)
});

function readCursor(cursor: string | null) {
	try {
		return cursorSchema.parse(JSON.parse(cursor ?? '{}'));
	} catch {
		return cursorSchema.parse({ seen: [], pages: {} });
	}
}

function scoped(watch: TrackerWatch, config: TrackerGithubWatchAdapterConfig) {
	const { repo, issueNumber } = watch.criteria;
	return (
		watch.channel === 'github' &&
		watch.state === 'active' &&
		(!watch.account || githubAccountLogin(watch.account) === githubAccountLogin(config.account)) &&
		repo?.toLowerCase() === config.repo.toLowerCase() &&
		/^[a-z0-9-]+\/[a-z0-9_][a-z0-9_.-]{0,99}$/i.test(repo) &&
		Number.isSafeInteger(issueNumber) &&
		Number(issueNumber) > 0
	);
}

function watchSender(reply: z.infer<typeof replySchema>, account: string, author?: string) {
	const sender = reply.user?.login;
	if (!sender) return undefined;
	const login = githubAccountLogin(sender);
	if (author) return login === author.toLowerCase() ? sender : undefined;
	if (
		login === githubAccountLogin(account) ||
		reply.user?.type === 'Bot' ||
		login.endsWith('[bot]')
	)
		return undefined;
	return sender;
}

function replyTime(review: boolean, reply: z.infer<typeof replySchema>) {
	if (review && reply.state === 'PENDING') return NaN;
	return Date.parse((review ? reply.submitted_at : reply.created_at) ?? '');
}
function matchReply(
	watch: TrackerWatch,
	account: string,
	feed: (typeof feeds)[number],
	reply: z.infer<typeof replySchema>
): InboundWatchMatch | undefined {
	const { repo, issueNumber, sender: author } = watch.criteria;
	const sender = watchSender(reply, account, author);
	if (!sender) return undefined;
	const review = feed === 'pullrequestreview';
	const receivedAt = replyTime(review, reply);
	if (!Number.isFinite(receivedAt) || receivedAt < watch.createdAt) return undefined;
	const route = feed === 'issuecomment' ? 'issues' : 'pull';
	const anchor = feed + (feed === 'discussion_r' ? '' : '-') + reply.id;
	const subject = `https://github.com/${repo}/${route}/${issueNumber}#${anchor}`;
	const body = review ? [reply.state, reply.body].filter(Boolean).join(' ') : (reply.body ?? '');
	const source = {
		channel: 'github' as const,
		account: watch.account || account,
		repo,
		issueNumber
	};
	const event = { ...source, externalEventId: anchor, sender, subject, body, receivedAt };
	if (!matchesInboundWatch(watch, event)) return undefined;
	const redacted = redactInboundWatchSummary(event);
	return { watchId: watch.id, event: { ...event, body: redacted.snippet }, redacted };
}

function failure(response: Response, now: number): InboundWatchPollResult {
	const { status, headers } = response;
	const limited = status === 403 || status === 429;
	const seconds = Number(headers.get('retry-after')) * 1000;
	const reset = Number(headers.get('x-ratelimit-reset')) * 1000 - now;
	const delay = seconds > 0 ? seconds : reset;
	const retryAfterMs = limited && Number.isFinite(delay) && delay > 0 ? delay : undefined;
	return {
		events: [],
		cursors: {},
		retryAfterMs,
		error: { retryable: limited || status >= 500, message: 'GitHub HTTP ' + status }
	};
}

function resource(watch: TrackerWatch, feed: (typeof feeds)[number]) {
	const { repo, issueNumber } = watch.criteria;
	const kind = feed === 'issuecomment' ? 'issues' : 'pulls';
	const collection = feed === 'pullrequestreview' ? 'reviews' : 'comments';
	return `https://api.github.com/repos/${repo}/${kind}/${issueNumber}/${collection}`;
}

function batchFor(watch: TrackerWatch) {
	const { seen, pages } = readCursor(watch.cursor);
	return { watch, seen: new Set(seen), pages, events: [] as InboundWatchMatch[] };
}

async function recordPage(
	batch: ReturnType<typeof batchFor>,
	feed: (typeof feeds)[number],
	account: string,
	response: Response
) {
	const rows = replySchema.array().parse(await response.json());
	for (const row of rows) {
		const match = matchReply(batch.watch, account, feed, row);
		if (!match || batch.seen.has(match.event.externalEventId)) continue;
		batch.events.push(match);
		batch.seen.add(match.event.externalEventId);
	}
	return rows.length === 100 || /rel="next"/.test(response.headers.get('link') ?? '');
}

function requestOptions(signal: AbortSignal, etag?: string): RequestInit {
	const headers = new Headers({
		accept: 'application/vnd.github+json',
		'user-agent': 'harness-tracker'
	});
	if (etag) headers.set('if-none-match', etag);
	return { method: 'GET', headers, signal, redirect: 'error' };
}

/** Reads only the configured repository through an injected GitHub transport. */
export class TrackerGithubWatchAdapter implements InboundWatchAdapter {
	readonly channel = 'github';
	constructor(private readonly config: TrackerGithubWatchAdapterConfig) {}

	async poll(
		watches: readonly TrackerWatch[],
		parentSignal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		const result: InboundWatchPollResult = { events: [], cursors: {} };
		const timeout = AbortSignal.timeout(12000);
		const signal = parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout;
		try {
			signal.throwIfAborted();
			for (const watch of watches) {
				if (!scoped(watch, this.config)) continue;
				const batch = batchFor(watch);
				for (const feed of feeds) {
					const error = await this.readFeed(batch, feed, signal);
					if (error) return error;
				}
				result.events.push(...batch.events.sort((a, b) => a.event.receivedAt - b.event.receivedAt));
				result.cursors[watch.id] = JSON.stringify({ seen: [...batch.seen], pages: batch.pages });
			}
			return result;
		} catch {
			parentSignal?.throwIfAborted();
			return {
				events: [],
				cursors: {},
				error: { retryable: true, message: 'GitHub watch read failed' }
			};
		}
	}

	private async readFeed(
		batch: ReturnType<typeof batchFor>,
		feed: (typeof feeds)[number],
		signal: AbortSignal
	) {
		const { watch, pages } = batch;
		const root = resource(watch, feed);
		for (let page = 1; ; page++) {
			signal.throwIfAborted();
			const key = feed + ':' + page;
			const cached = pages[key];
			const url = root + '?per_page=100&page=' + page;
			const response = await this.config.request(url, requestOptions(signal, cached?.etag));
			if (response.status === 304 && cached) {
				if (cached.next) continue;
				return undefined;
			}
			if (!response.ok) return this.readError(response, feed);
			const next = await recordPage(batch, feed, this.config.account, response);
			const etag = response.headers.get('etag');
			if (etag) pages[key] = { etag, next };
			else delete pages[key];
			if (!next) return undefined;
		}
	}

	private async readError(response: Response, feed: string) {
		await response.body?.cancel();
		if (response.status === 404 && feed !== 'issuecomment') return undefined;
		return failure(response, (this.config.now ?? Date.now)());
	}
}
