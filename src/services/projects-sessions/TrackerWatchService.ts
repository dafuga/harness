// @harness-uid u_czg2fbhok3
import { requiresArtifactReceipt } from '../../utils/projects-sessions/trackerBlockedWait';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { matchesInboundWatch } from '../../adapters/projects-sessions/MockInboundWatchAdapter';
import type { InboundWatchEvent } from '../../adapters/projects-sessions/MockInboundWatchAdapter.types';
import type { TrackerItemReadRepository } from '../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerWatchRepository } from '../../repositories/projects-sessions/TrackerWatchRepository';
import type {
	TrackerWatch,
	TrackerWatchFilter
} from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import type {
	TrackerWatchAccountSummary,
	TrackerWatchAddInput,
	TrackerWatchApplyResult,
	TrackerWatchServiceOptions
} from './TrackerWatchService.types';
import type { TrackerWatchChannel } from '../../utils/projects-sessions/redactInboundWatchSummary.types';

const channelSchema = z.enum(['gmail', 'messenger', 'github', 'slack', 'telegram']);
const criteriaSchema = z
	.strictObject({
		threadId: z.string().trim().min(1).max(256).optional(),
		sender: z.string().trim().min(1).max(256).optional(),
		subject: z.string().trim().min(1).max(256).optional(),
		repo: z.string().trim().min(1).max(256).optional(),
		issueNumber: z.int().positive().optional(),
		channelId: z.string().trim().min(1).max(256).optional(),
		threadTs: z.string().trim().min(1).max(128).optional(),
		chatId: z.string().trim().min(1).max(256).optional()
	})
	.refine(
		(c) => Object.values(c).some((v) => v !== undefined),
		'at least one match criterion is required'
	);

const addSchema = z.strictObject({
	itemId: z.string().trim().min(1).max(128),
	channel: channelSchema,
	account: z.string().trim().max(256).optional(),
	criteria: criteriaSchema,
	unblockOnReply: z.boolean().optional(),
	oneShot: z.boolean().optional()
});

const eventSchema = z.strictObject({
	externalEventId: z.string().trim().min(1).max(256),
	channel: channelSchema,
	account: z.string().trim().max(256).optional(),
	accountLabel: z.string().trim().max(64).optional(),
	threadId: z.string().trim().max(256).optional(),
	sender: z.string().trim().min(1).max(256),
	subject: z.string().max(512).optional(),
	repo: z.string().trim().max(256).optional(),
	issueNumber: z.int().positive().optional(),
	channelId: z.string().trim().max(256).optional(),
	threadTs: z.string().trim().max(128).optional(),
	chatId: z.string().trim().max(256).optional(),
	body: z.string().max(65_536),
	receivedAt: z.number().int().nonnegative(),
	outbound: z.boolean().optional(),
	draft: z.boolean().optional()
});

function watchError(message: string, status: number): Error & { status: number } {
	return Object.assign(new Error(message), { status });
}

function defaultWatchId(): string {
	return `w_${randomBytes(5).toString('hex')}`;
}

function notMatched(watch: TrackerWatch, reason: string): TrackerWatchApplyResult {
	return { matched: false, duplicate: false, unblocked: false, watch, reason };
}

/** Manages item-level inbound watches, secret-safe redaction, and idempotent event delivery. */
export class TrackerWatchService {
	private readonly now: () => number;
	private readonly createId: () => string;
	private readonly configuredAccounts: readonly TrackerWatchAccountSummary[];

	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly items: TrackerItemReadRepository,
		private readonly watches: TrackerWatchRepository,
		options: TrackerWatchServiceOptions = {}
	) {
		this.now = options.now ?? Date.now;
		this.createId = options.createId ?? defaultWatchId;
		this.configuredAccounts = options.accounts ? [...options.accounts] : [];
	}

	accounts(channel?: TrackerWatchChannel): TrackerWatchAccountSummary[] {
		return channel
			? this.configuredAccounts.filter((entry) => entry.channel === channel)
			: [...this.configuredAccounts];
	}

	add(raw: TrackerWatchAddInput): TrackerWatch {
		const parsed = addSchema.safeParse(raw);
		if (!parsed.success) throw watchError(parsed.error.issues[0]?.message ?? 'invalid watch', 400);
		const input = parsed.data;
		const item = this.items.resolve(input.itemId);
		const unblockOnReply = input.unblockOnReply ?? item.status === 'blocked';
		const oneShot = input.oneShot ?? true;
		return this.watches.create({
			id: this.createId(),
			itemId: item.id,
			channel: input.channel,
			account: input.account ?? '',
			criteria: input.criteria,
			unblockOnReply,
			oneShot,
			createdAt: this.now()
		});
	}

	list(filter: TrackerWatchFilter = {}): TrackerWatch[] {
		const itemId = filter.itemId ? this.items.resolve(filter.itemId).id : undefined;
		return this.watches.list({ ...filter, itemId });
	}

	remove(watchId: string): TrackerWatch {
		const cancelled = this.watches.cancel(watchId, this.now());
		if (!cancelled) throw watchError(`watch not found: ${watchId}`, 404);
		return cancelled;
	}

	applyEvent(watchId: string, rawEvent: InboundWatchEvent): TrackerWatchApplyResult {
		const parsed = eventSchema.safeParse(rawEvent);
		if (!parsed.success) throw watchError(parsed.error.issues[0]?.message ?? 'invalid event', 400);
		const event = parsed.data;
		const watch = this.watches.find(watchId);
		if (!watch) throw watchError(`watch not found: ${watchId}`, 404);
		if (this.watches.hasEvent(watch.id, event.externalEventId))
			return { matched: true, duplicate: true, unblocked: false, watch };
		if (watch.state !== 'active') return notMatched(watch, `watch is ${watch.state}`);
		if (!matchesInboundWatch(watch, event))
			return notMatched(watch, 'event did not match watch criteria');
		const redacted = redactInboundWatchSummary({
			channel: event.channel,
			account: event.account ?? (watch.account || undefined),
			sender: event.sender,
			receivedAt: event.receivedAt,
			subject: event.subject,
			body: event.body
		});
		const at = this.now();
		return this.commitMatchedEvent(watch, event, redacted.summary, at);
	}

	private commitMatchedEvent(
		watch: TrackerWatch,
		event: InboundWatchEvent,
		summary: string,
		at: number
	): TrackerWatchApplyResult {
		return this.store.commitLocal<TrackerWatchApplyResult>(() => {
			const inserted = this.watches.recordEvent({
				watchId: watch.id,
				externalEventId: event.externalEventId,
				sender: event.sender,
				summary,
				receivedAt: event.receivedAt,
				recordedAt: at
			});
			if (!inserted)
				return { result: { matched: true, duplicate: true, unblocked: false, summary, watch } };
			const item = watch.unblockOnReply && this.items.get(watch.itemId);
			const shouldUnblock =
				item && item.status === 'blocked' && !requiresArtifactReceipt(item.blocked_reason);
			const fields: Record<string, string | null> = shouldUnblock
				? { 'note+': summary, status: 'open', blocked_reason: null }
				: { 'note+': summary };
			const updated = watch.oneShot ? (this.watches.markTriggered(watch.id, at) ?? watch) : watch;
			return {
				operation: { itemId: watch.itemId, fields, actor: 'watch' },
				result: {
					matched: true,
					duplicate: false,
					unblocked: shouldUnblock,
					summary,
					watch: updated
				}
			};
		});
	}
}
