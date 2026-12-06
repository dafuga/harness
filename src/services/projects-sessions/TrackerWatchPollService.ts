// @harness-uid u_rbd4esrkps
import type {
	InboundWatchAdapter,
	InboundWatchMatch
} from '../../adapters/projects-sessions/MockInboundWatchAdapter.types';
import type { TrackerWatchRepository } from '../../repositories/projects-sessions/TrackerWatchRepository';
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import type { TrackerWatchChannel } from '../../utils/projects-sessions/redactInboundWatchSummary.types';
import type { TrackerWatchService } from './TrackerWatchService';
import type {
	TrackerWatchBackoffState,
	TrackerWatchChannelError,
	TrackerWatchNotification,
	TrackerWatchPollOptions,
	TrackerWatchPollRun
} from './TrackerWatchPollService.types';

const DEFAULT_BASE_BACKOFF_MS = 15_000;
const DEFAULT_MAX_BACKOFF_MS = 15 * 60_000;

/** Polls active inbound watches on the hub under an exclusive lease with per-channel backoff. */
export class TrackerWatchPollService {
	private readonly now: () => number;
	private readonly backoff = new Map<TrackerWatchChannel, TrackerWatchBackoffState>();

	constructor(
		private readonly repository: TrackerWatchRepository,
		private readonly watches: TrackerWatchService,
		private readonly options: TrackerWatchPollOptions
	) {
		this.now = options.now ?? Date.now;
	}

	async pollOnce(signal?: AbortSignal): Promise<TrackerWatchPollRun> {
		if (this.options.hostEffectsHeld)
			return { leased: false, skipped: 'held', delivered: 0, duplicates: 0, errors: [] };
		const release = this.options.lease.tryAcquire();
		if (!release)
			return { leased: false, skipped: 'lease-busy', delivered: 0, duplicates: 0, errors: [] };
		try {
			return await this.pollChannels(signal);
		} finally {
			release();
		}
	}

	private async pollChannels(signal?: AbortSignal): Promise<TrackerWatchPollRun> {
		const active = this.repository.list({ state: 'active' });
		const result: TrackerWatchPollRun = { leased: true, delivered: 0, duplicates: 0, errors: [] };
		for (const adapter of this.options.adapters) {
			signal?.throwIfAborted();
			const channelWatches = active.filter((w) => w.channel === adapter.channel);
			if (!channelWatches.length || this.isBackedOff(adapter.channel)) continue;
			await this.pollOneChannel(adapter, channelWatches, result, signal);
		}
		return result;
	}

	private async pollOneChannel(
		adapter: InboundWatchAdapter,
		channelWatches: readonly TrackerWatch[],
		run: TrackerWatchPollRun,
		signal?: AbortSignal
	): Promise<void> {
		const polled = await this.safePoll(adapter, channelWatches, signal);
		if (polled.error) {
			run.errors.push(this.recordFailure(adapter.channel, polled.error, polled.retryAfterMs));
			return;
		}
		this.backoff.delete(adapter.channel);
		for (const match of polled.events) await this.deliverMatch(match, run);
		const at = this.now();
		for (const [watchId, cursor] of Object.entries(polled.cursors))
			this.repository.updateCursor(watchId, cursor, at);
	}

	private async safePoll(
		adapter: InboundWatchAdapter,
		watches: readonly TrackerWatch[],
		signal?: AbortSignal
	) {
		try {
			return await adapter.poll(watches, signal);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return { events: [], cursors: {}, error: { retryable: true, message } };
		}
	}

	private async deliverMatch(match: InboundWatchMatch, run: TrackerWatchPollRun): Promise<void> {
		const applied = this.watches.applyEvent(match.watchId, match.event);
		if (!applied.matched) return;
		if (applied.duplicate) {
			run.duplicates += 1;
			return;
		}
		run.delivered += 1;
		if (!applied.watch || !applied.summary) return;
		await this.sendNotification({
			itemId: applied.watch.itemId,
			watchId: applied.watch.id,
			channel: applied.watch.channel,
			summary: applied.summary,
			unblocked: applied.unblocked
		});
	}

	private async sendNotification(alert: TrackerWatchNotification): Promise<void> {
		try {
			if (this.options.notify) await this.options.notify(alert);
			if (this.options.notifications) await this.options.notifications.tick([alert.itemId]);
		} catch {
			// Delivery already persisted note and unblock; notification errors must not abort remaining matches.
		}
	}

	private isBackedOff(channel: TrackerWatchChannel): boolean {
		const state = this.backoff.get(channel);
		return Boolean(state && this.now() < state.nextAllowedAt);
	}

	private recordFailure(
		channel: TrackerWatchChannel,
		error: { retryable: boolean; message: string },
		retryAfterMs?: number
	): TrackerWatchChannelError {
		const prev = this.backoff.get(channel)?.failures ?? 0;
		const failures = prev + 1;
		const base = this.options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
		const max = this.options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
		const delay = retryAfterMs ?? Math.min(max, base * 2 ** (failures - 1));
		const nextAllowedAt = this.now() + delay;
		this.backoff.set(channel, { failures, nextAllowedAt });
		return { channel, retryable: error.retryable, message: error.message, nextAllowedAt };
	}
}
