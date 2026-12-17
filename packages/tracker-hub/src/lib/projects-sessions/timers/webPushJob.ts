import type { PushState, WebPushJobDeps } from './timerInternals.types';
import type { PushAsk, PushMessage, TimerItem, TimerJobOutcome, WebPushSink } from './timers.types';
import { defaultTrackerTimeZone, quietHourBoundary } from './timerTime';
import {
	deliveredState,
	failedState,
	nextDueTime,
	planPush,
	pushRepeatMs,
	pushSpacingMs,
	readPushState,
	writePushState
} from './webPushState';

export { pushRepeatMs, pushSpacingMs };

const minuteMs = 60_000;
const recheckMs = 5 * minuteMs;
const danielQuietHours = {
	enabled: true,
	start: '22:00',
	end: '08:00',
	tz: defaultTrackerTimeZone
};

/** Run one durable web-push tick: quiet hours, retry backoff, and expired subscription pruning. */
export async function runWebPushJob(deps: WebPushJobDeps): Promise<TimerJobOutcome> {
	const { sql, store, fence, sink, now } = deps;
	const generation = fence.workerGeneration('web-push', now);
	if (generation === undefined) {
		return { job: 'web-push', ran: false, effects: 0, nextAt: null };
	}
	const quietEnd = quietHourBoundary(now, danielQuietHours);
	if (quietEnd > now) {
		return { job: 'web-push', ran: true, effects: 0, nextAt: quietEnd };
	}
	const asks = openAsks(store.listItems());
	const keys = await Promise.all(asks.map(hashAsk));
	const plan = planPush(keys, readPushState(sql), now);
	if (!plan.due) {
		writePushState(sql, plan.state);
		return { job: 'web-push', ran: true, effects: 0, nextAt: plan.nextAt };
	}
	const effectKey = pushEffectKey(keys, plan.state.lastSentAt);
	if (fence.hasRecordedEffect('web-push', effectKey)) {
		writePushState(sql, deliveredState(keys, now));
		return { job: 'web-push', ran: true, effects: 0, nextAt: now + pushRepeatMs };
	}
	const outcome = await attemptDelivery({ sink, asks, keys, state: plan.state, now });
	if (
		outcome.delivered &&
		!fence.recordWorkerEffect('web-push', generation, effectKey, 'delivered')
	) {
		return { job: 'web-push', ran: false, effects: 0, nextAt: null };
	}
	writePushState(sql, outcome.state);
	return {
		job: 'web-push',
		ran: true,
		effects: outcome.delivered ? 1 : 0,
		nextAt: nextDueTime(keys, outcome.state)
	};
}

function openAsks(items: readonly TimerItem[]): PushAsk[] {
	const asks: PushAsk[] = [];
	for (const item of items) {
		const status = String(item.state.status ?? 'open');
		if (status === 'done' || status === 'ignored') continue;
		const question = typeof item.state.question === 'string' ? item.state.question.trim() : '';
		if (!question) continue;
		const title = typeof item.state.title === 'string' ? item.state.title : item.id;
		asks.push({ itemId: item.id, title, question });
	}
	return asks.sort((a, b) => a.itemId.localeCompare(b.itemId));
}

async function hashAsk(ask: PushAsk): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ask.question));
	const hex = [...new Uint8Array(digest)]
		.slice(0, 8)
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('');
	return `${ask.itemId}:${hex}`;
}

function pushEffectKey(keys: readonly string[], lastSentAt: number | null): string {
	const cycle = lastSentAt === null ? 'initial' : String(lastSentAt);
	return `web-push|${cycle}|${[...keys].sort().join(',')}`;
}

async function attemptDelivery(input: {
	sink: WebPushSink;
	asks: readonly PushAsk[];
	keys: readonly string[];
	state: PushState;
	now: number;
}): Promise<{ state: PushState; delivered: boolean }> {
	const { sink, asks, keys, state, now } = input;
	try {
		const view = await sink.readSenderView();
		const quietEnd = quietHourBoundary(now, { ...view.quiet, tz: defaultTrackerTimeZone });
		if (quietEnd > now) {
			return {
				state: { ...state, holdUntil: Math.min(quietEnd, now + recheckMs) },
				delivered: false
			};
		}
		const message = buildPushMessage(asks);
		const results = await Promise.all(
			view.subscriptions.map(async (target) => ({
				endpoint: target.endpoint,
				outcome: await sink.send(target, message)
			}))
		);
		const pick = (wanted: string) =>
			results.filter((entry) => entry.outcome === wanted).map((entry) => entry.endpoint);
		const delivered = pick('delivered');
		const gone = pick('gone');
		if (delivered.length || gone.length) {
			await sink.reportDelivery({ delivered, gone }).catch(() => {});
		}
		if (delivered.length) return { state: deliveredState(keys, now), delivered: true };
		if (pick('failed').length) {
			return {
				state: failedState(state, 'No push service accepted the message', now),
				delivered: false
			};
		}
		return {
			state: { ...state, holdUntil: now + minuteMs, failures: 0, lastError: null },
			delivered: false
		};
	} catch (error) {
		const reason = error instanceof Error ? error.message : 'send failed';
		return { state: failedState(state, reason.slice(0, 200), now), delivered: false };
	}
}

function buildPushMessage(asks: readonly PushAsk[]): PushMessage {
	const first = asks[0];
	const body =
		asks.length === 1
			? first.question
			: `${first.title} and ${asks.length - 1} more waiting for you`;
	return {
		title: asks.length === 1 ? first.title : `${asks.length} items need you`,
		body,
		count: asks.length,
		itemIds: asks.map((ask) => ask.itemId)
	};
}
