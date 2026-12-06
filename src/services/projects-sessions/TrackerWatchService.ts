// @harness-uid u_czg2fbhok3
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
	TrackerWatchAddInput,
	TrackerWatchApplyResult,
	TrackerWatchServiceOptions
} from './TrackerWatchService.types';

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

function defaultWatchId(): string {
	return `w_${randomBytes(5).toString('hex')}`;
}

/** Manages item-level inbound watches, secret-safe redaction, and idempotent event delivery. */
export class TrackerWatchService {
	private readonly now: () => number;
	private readonly createId: () => string;

	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly items: TrackerItemReadRepository,
		private readonly watches: TrackerWatchRepository,
		options: TrackerWatchServiceOptions = {}
	) {
		this.now = options.now ?? Date.now;
		this.createId = options.createId ?? defaultWatchId;
	}

	add(raw: TrackerWatchAddInput): TrackerWatch {
		const input = addSchema.parse(raw);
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
		if (!cancelled) throw new RangeError(`watch not found: ${watchId}`);
		return cancelled;
	}

	applyEvent(watchId: string, rawEvent: InboundWatchEvent): TrackerWatchApplyResult {
		const event = eventSchema.parse(rawEvent);
		const watch = this.watches.find(watchId);
		if (!watch) throw new RangeError(`watch not found: ${watchId}`);
		if (this.watches.hasEvent(watch.id, event.externalEventId))
			return { matched: true, duplicate: true, unblocked: false, watch };
		if (watch.state !== 'active')
			return {
				matched: false,
				duplicate: false,
				unblocked: false,
				watch,
				reason: `watch is ${watch.state}`
			};
		if (!matchesInboundWatch(watch, event))
			return {
				matched: false,
				duplicate: false,
				unblocked: false,
				watch,
				reason: 'event did not match watch criteria'
			};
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
		const inserted = this.watches.recordEvent({
			watchId: watch.id,
			externalEventId: event.externalEventId,
			sender: event.sender,
			summary,
			receivedAt: event.receivedAt,
			recordedAt: at
		});
		if (!inserted) return { matched: true, duplicate: true, unblocked: false, summary, watch };
		const item = this.items.get(watch.itemId);
		const shouldUnblock = watch.unblockOnReply && item.status === 'blocked';
		const fields: Record<string, string | null> = { 'note+': summary };
		if (shouldUnblock) {
			fields.status = 'open';
			fields.blocked_reason = null;
		}
		this.store.appendLocal({ itemId: watch.itemId, fields, actor: 'watch' });
		const updated = watch.oneShot ? (this.watches.markTriggered(watch.id, at) ?? watch) : watch;
		return { matched: true, duplicate: false, unblocked: shouldUnblock, summary, watch: updated };
	}
}
