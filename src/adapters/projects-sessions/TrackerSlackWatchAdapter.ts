// @harness-uid u_rciiub5ibz
import type { PlatformEvent } from '../../core/agents-providers/platformAdapter.types';
import type { QaSlackMessage } from '../../core/agents-providers/qaSync.types';
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';
import { SlackRequestError } from '../agents-providers/slack-adapter/SlackRequestError';
import {
	channelId,
	slackTimestamp,
	teamId,
	userId
} from '../agents-providers/slack-adapter/slackWire';
import { matchesInboundWatch } from './MockInboundWatchAdapter';
import type {
	InboundWatchAdapter,
	InboundWatchEvent,
	InboundWatchPollResult
} from './MockInboundWatchAdapter.types';
import type { TrackerSlackWatchAdapterConfig } from './TrackerSlackWatchAdapter.types';

function order(ts: string) {
	const [seconds, fraction] = ts.split('.');
	return seconds.padStart(20, '0') + fraction.padEnd(9, '0');
}

function validReply(channel: string, parent: string, ts: string) {
	return (
		channelId.safeParse(channel).success &&
		slackTimestamp.safeParse(ts).success &&
		slackTimestamp.safeParse(parent).success &&
		order(ts) > order(parent)
	);
}

function reply(
	config: TrackerSlackWatchAdapterConfig,
	bot: string,
	[channel, parent]: [string, string],
	row: QaSlackMessage
) {
	const { ts, user } = row;
	if (!user || row.botId || row.subtype || bot === user || config.selfUserIds.includes(user))
		return undefined;
	if (
		!userId.safeParse(user).success ||
		!config.channels.includes(channel) ||
		!validReply(channel, parent, ts)
	)
		return undefined;
	const receivedAt = Number(order(ts).slice(0, -6));
	if (receivedAt > 8640000000000000) return undefined;
	const metadata = {
		channel: 'slack' as const,
		account: config.workspaceId,
		sender: user,
		receivedAt
	};
	const redacted = redactInboundWatchSummary({ ...metadata, body: row.text });
	return {
		...metadata,
		channelId: channel,
		threadTs: parent,
		externalEventId: channel + ':' + ts,
		body: redacted.snippet
	};
}

function collect(
	watch: TrackerWatch,
	batch: Map<string, InboundWatchEvent> = new Map(),
	pending: Iterable<InboundWatchEvent>,
	result: InboundWatchPollResult
) {
	for (const event of pending) {
		if (event.channelId === watch.criteria.channelId && event.threadTs === watch.criteria.threadTs)
			batch.set(event.externalEventId.split(':')[1], event);
	}
	const after = order(watch.cursor ?? watch.criteria.threadTs!);
	for (const [ts, event] of [...batch].sort(([a], [b]) => order(a).localeCompare(order(b)))) {
		if (order(ts) <= after || !matchesInboundWatch(watch, event)) continue;
		result.events.push({ watchId: watch.id, event, redacted: redactInboundWatchSummary(event) });
		result.cursors[watch.id] = ts;
	}
}

function nextCursor(watch: TrackerWatch, result: InboundWatchPollResult) {
	return result.cursors[watch.id] ?? watch.cursor;
}

function eligible(watch: TrackerWatch, config: TrackerSlackWatchAdapterConfig) {
	const { channelId: channel, threadTs } = watch.criteria;
	return (
		watch.channel === 'slack' &&
		watch.state === 'active' &&
		watch.account === config.workspaceId &&
		channel &&
		config.channels.includes(channel) &&
		channelId.safeParse(channel).success &&
		slackTimestamp.safeParse(threadTs).success &&
		(watch.cursor === null || slackTimestamp.safeParse(watch.cursor).success)
	);
}

/** Buffers only redacted replies. The hub owns subscription lifetime, lease and durable cursors. */
export class TrackerSlackWatchAdapter implements InboundWatchAdapter {
	readonly channel = 'slack';
	private listening = false;
	private bot = '';
	private generation = 0;
	private scanned = new Map<string, string | null>();
	private pending = new Map<string, InboundWatchEvent>();

	constructor(private readonly config: TrackerSlackWatchAdapterConfig) {}

	async subscribe(signal: AbortSignal): Promise<void> {
		signal.throwIfAborted();
		if (this.listening) throw new SlackRequestError('busy');
		this.listening = true;
		try {
			const platform = this.config.platform(async () => {
				if (signal.aborted) return;
				this.invalidate();
				await this.config.wake();
			});
			const identity = await platform.identity();
			if (
				identity.workspaceId !== this.config.workspaceId ||
				!teamId.safeParse(identity.workspaceId).success
			)
				throw new SlackRequestError('identity-mismatch');
			signal.throwIfAborted();
			await this.config.history.identity();
			signal.throwIfAborted();
			this.bot = identity.botUserId;
			await platform.subscribe(async (event, session) => {
				if (!session.aborted && !signal.aborted) await this.receive(event);
			}, signal);
		} catch (error) {
			if (signal.aborted) return;
			if (error instanceof SlackRequestError) throw error;
			throw new SlackRequestError('provider-unavailable');
		} finally {
			this.listening = false;
			this.bot = '';
			this.pending.clear();
			this.invalidate();
		}
	}

	private invalidate() {
		this.generation++;
		this.scanned.clear();
	}

	private async receive(event: PlatformEvent) {
		if (!event.threadId) return;
		const incoming = reply(this.config, this.bot, [event.channelId, event.threadId], {
			user: event.senderId,
			ts: event.messageId,
			text: event.text
		});
		if (!incoming) return;
		if (this.pending.size >= 1000) {
			this.pending.clear();
			this.invalidate();
		}
		this.pending.set(incoming.externalEventId, incoming);
		await this.config.wake();
	}

	async poll(
		watches: readonly TrackerWatch[],
		signal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		signal?.throwIfAborted();
		const result: InboundWatchPollResult = { events: [], cursors: {} };
		if (!this.bot) return result;
		const generation = this.generation;
		const active = watches.filter((w) => eligible(w, this.config));
		const batches = new Map<string, Map<string, InboundWatchEvent>>();
		const scanned = new Map<string, string | null>();
		try {
			for (const watch of active) {
				if (this.scanned.get(watch.id) !== watch.cursor)
					batches.set(watch.id, await this.history(watch));
				signal?.throwIfAborted();
			}
			if (generation !== this.generation) return result;
			// Merge after all awaits so socket replies racing history precede cursor advancement.
			for (const watch of active) {
				collect(watch, batches.get(watch.id), this.pending.values(), result);
				scanned.set(watch.id, nextCursor(watch, result));
			}
			this.scanned = scanned;
			this.pending.clear();
			return result;
		} catch {
			signal?.throwIfAborted();
			return {
				events: [],
				cursors: {},
				error: { retryable: true, message: 'Slack reply history unavailable' }
			};
		}
	}

	private async history(watch: TrackerWatch) {
		const channel = watch.criteria.channelId!;
		const parent = watch.criteria.threadTs!;
		const batch = new Map<string, InboundWatchEvent>();

		for (const row of await this.config.history.replies(channel, parent)) {
			const event = reply(this.config, this.bot, [channel, parent], row);
			if (event) batch.set(row.ts, event);
		}
		return batch;
	}
}
