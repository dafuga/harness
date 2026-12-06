// @harness-uid u_b57gqlbs5n
import { matchesInboundWatch } from './MockInboundWatchAdapter';
import type {
	InboundWatchAdapter,
	InboundWatchEvent,
	InboundWatchMatch,
	InboundWatchPollResult
} from './MockInboundWatchAdapter.types';
import type {
	MessengerNotificationRecord,
	TrackerMessengerWatchAdapterConfig
} from './TrackerMessengerWatchAdapter.types';
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';

const MESSENGER_APP_PREFIXES = ['com.facebook.archon', 'com.facebook.messenger'];
const CHROME_MESSENGER_HOSTS = ['messenger.com', 'facebook.com'];
const GENERIC_TITLES = new Set(['', 'facebook', 'messenger']);

function isMessengerRecord(record: MessengerNotificationRecord): boolean {
	const app = record.app.toLowerCase();
	if (MESSENGER_APP_PREFIXES.some((prefix) => app.startsWith(prefix))) return true;
	if (!app.startsWith('com.google.chrome')) return false;
	const subtitle = record.subtitle.toLowerCase();
	return CHROME_MESSENGER_HOSTS.some((host) => subtitle.includes(host));
}

function resolveSender(record: MessengerNotificationRecord): string | undefined {
	let name = record.title.trim();
	if (GENERIC_TITLES.has(name.toLowerCase()) && record.body.includes(':')) {
		name = record.body.split(':', 1)[0].split(' to ')[0].trim();
	}
	return GENERIC_TITLES.has(name.toLowerCase()) ? undefined : name;
}

function toMessengerEvent(
	record: MessengerNotificationRecord,
	account?: string
): InboundWatchEvent | undefined {
	if (!isMessengerRecord(record)) return undefined;
	const sender = resolveSender(record);
	if (!sender) return undefined;
	const receivedAt =
		Number.isFinite(record.deliveredAtMs) && Math.abs(record.deliveredAtMs) <= 8.64e15
			? record.deliveredAtMs
			: Date.now();
	return {
		externalEventId: `usernoted:${record.recId}`,
		channel: 'messenger',
		account,
		threadId: record.threadId,
		sender,
		body: record.body,
		receivedAt
	};
}

function parseRecId(cursor: string | null): number {
	if (!cursor) return 0;
	const parsed = Number(cursor);
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

/** Read-only Facebook Messenger watch adapter reusing macOS usernoted notification records. */
export class TrackerMessengerWatchAdapter implements InboundWatchAdapter {
	readonly channel = 'messenger' as const;

	constructor(private readonly config: TrackerMessengerWatchAdapterConfig) {}

	async poll(
		watches: readonly TrackerWatch[],
		signal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		const active = watches.filter((w) => w.state === 'active' && w.channel === 'messenger');
		if (!active.length) return { events: [], cursors: {} };
		const minCursor = Math.min(...active.map((w) => parseRecId(w.cursor)));
		try {
			const records = await this.config.readNotifications(minCursor, signal);
			return this.matchRecords(active, records);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return { events: [], cursors: {}, error: { retryable: true, message } };
		}
	}

	private matchRecords(
		watches: readonly TrackerWatch[],
		records: readonly MessengerNotificationRecord[]
	): InboundWatchPollResult {
		const events: InboundWatchMatch[] = [];
		const cursors: Record<string, string> = {};
		const maxSeen = records.reduce(
			(max, r) => (Number.isSafeInteger(r.recId) && r.recId > max ? r.recId : max),
			0
		);
		for (const watch of watches) {
			const after = parseRecId(watch.cursor);
			this.collectForWatch(watch, records, after, events);
			if (maxSeen > after) cursors[watch.id] = String(maxSeen);
		}
		return { events, cursors };
	}

	private collectForWatch(
		watch: TrackerWatch,
		records: readonly MessengerNotificationRecord[],
		after: number,
		events: InboundWatchMatch[]
	): void {
		for (const record of records) {
			if (!Number.isSafeInteger(record.recId) || record.recId <= after) continue;
			const event = toMessengerEvent(record, this.config.account);
			if (!event || !matchesInboundWatch(watch, event)) continue;
			const redacted = redactInboundWatchSummary({
				channel: 'messenger',
				account: this.config.account,
				sender: event.sender,
				receivedAt: event.receivedAt,
				body: event.body
			});
			events.push({ watchId: watch.id, event, redacted });
		}
	}
}
