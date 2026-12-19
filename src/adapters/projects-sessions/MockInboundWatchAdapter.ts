// @harness-uid u_wd7clkcbnk
import type {
	TrackerWatch,
	TrackerWatchCriteria
} from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';
import type { TrackerWatchChannel } from '../../utils/projects-sessions/redactInboundWatchSummary.types';
import type {
	InboundWatchAdapter,
	InboundWatchEvent,
	InboundWatchMatch,
	InboundWatchPollResult
} from './MockInboundWatchAdapter.types';

const EXACT_KEYS = ['threadId', 'repo', 'issueNumber', 'channelId', 'threadTs', 'chatId'] as const;
const CONTAINS_KEYS = ['sender', 'subject'] as const;

function matchesCriteria(criteria: TrackerWatchCriteria, event: InboundWatchEvent): boolean {
	for (const key of EXACT_KEYS) {
		if (criteria[key] !== undefined && event[key] !== criteria[key]) return false;
	}
	for (const key of CONTAINS_KEYS) {
		const expected = criteria[key];
		if (expected && !(event[key] ?? '').toLowerCase().includes(expected.toLowerCase()))
			return false;
	}
	return true;
}

/** Checks whether a watch account selector (empty, single, or comma-separated emails/labels) matches. */
export function matchesWatchAccount(
	watchAccount: string | undefined,
	account?: string,
	label?: string
): boolean {
	const raw = watchAccount?.trim();
	if (!raw) return true;
	const candidates = [account, label]
		.map((value) => value?.trim().toLowerCase())
		.filter((value): value is string => Boolean(value));
	if (!candidates.length) return true;
	const targets = raw
		.split(',')
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);
	return !targets.length || targets.some((target) => candidates.includes(target));
}

/** Checks whether an inbound event matches an active watch without leaking outbound/draft items. */
export function matchesInboundWatch(watch: TrackerWatch, event: InboundWatchEvent): boolean {
	if (event.outbound || event.draft) return false;
	if (watch.channel !== event.channel) return false;
	if (!matchesWatchAccount(watch.account, event.account, event.accountLabel)) return false;
	return matchesCriteria(watch.criteria, event);
}

/** Deterministic network-free watch adapter backed by in-memory fixture events. */
export class MockInboundWatchAdapter implements InboundWatchAdapter {
	private readonly fixtures: InboundWatchEvent[];

	constructor(
		readonly channel: TrackerWatchChannel,
		fixtures: readonly InboundWatchEvent[] = []
	) {
		this.fixtures = [...fixtures];
	}

	enqueue(...events: InboundWatchEvent[]): void {
		this.fixtures.push(...events);
	}

	async poll(
		watches: readonly TrackerWatch[],
		signal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		signal?.throwIfAborted();
		const events: InboundWatchMatch[] = [];
		const cursors: Record<string, string> = {};
		for (const watch of watches) {
			if (watch.state !== 'active' || watch.channel !== this.channel) continue;
			for (const event of this.fixtures) {
				if (!matchesInboundWatch(watch, event)) continue;
				const redacted = redactInboundWatchSummary({
					channel: event.channel,
					account: event.account ?? (watch.account || undefined),
					sender: event.sender,
					receivedAt: event.receivedAt,
					subject: event.subject,
					body: event.body
				});
				events.push({ watchId: watch.id, event, redacted });
				cursors[watch.id] = event.externalEventId;
			}
		}
		return { events, cursors };
	}
}
