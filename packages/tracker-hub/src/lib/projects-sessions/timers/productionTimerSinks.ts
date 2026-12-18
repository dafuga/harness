import {
	readSenderView,
	reportPushDelivery,
	sendWebPush
} from '../../../../../../src/services/projects-sessions/tracker-web-push-service/webPushTransport';
import type { WebPushConfig } from '../../../../../../src/services/projects-sessions/tracker-web-push-service/webPush.types';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import type { TimerDispatcherOptions } from './timerInternals.types';
import type { RecurringRunIntent, ReminderDelivery } from './timers.types';

function pushConfig(env: TrackerHubEnv): WebPushConfig {
	try {
		const config = JSON.parse(String(env.TRACKER_WEB_PUSH_CONFIG));
		const url = new URL(config.hubOrigin);
		if (
			config.version === 1 &&
			url.protocol === 'https:' &&
			url.origin === config.hubOrigin &&
			typeof config.publicKey === 'string' &&
			/^[\w-]{87}$/.test(config.publicKey) &&
			typeof config.privateKey === 'string' &&
			/^[\w-]{43}$/.test(config.privateKey)
		)
			return config;
	} catch {
		/* Never include the input in the persisted failure. */
	}
	throw new Error('Web Push configuration unavailable');
}

/** Persist a deduplicated CoS pickup and optional webhook before acknowledging the timer. */
function enqueue(
	storage: DurableObjectStorage,
	env: TrackerHubEnv,
	event: string,
	effect: ReminderDelivery | RecurringRunIntent
) {
	const { operation, itemId } = effect;
	const now = Date.now();
	const payload = JSON.stringify({
		event_id: operation,
		event,
		to: 'chief_of_staff',
		item_id: itemId,
		...effect
	});
	storage.transactionSync(() => {
		const sql = storage.sql;
		sql.exec(
			"INSERT OR IGNORE INTO chief_inbox(id,kind,item_id,payload,created_at) VALUES (?,'hub_message',?,?,?)",
			operation,
			itemId,
			payload,
			now
		);
		if (env.TRACKER_CHIEF_WEBHOOK_URL)
			sql.exec(
				"INSERT OR IGNORE INTO chief_outbox(id,kind,item_id,payload,next_at,created_at,fence_generation) VALUES (?,'hub_message',?,?,?,?,0)",
				operation,
				itemId,
				payload,
				now,
				now
			);
	});
}

export function productionTimerSinks(
	storage: DurableObjectStorage,
	env: TrackerHubEnv
): TimerDispatcherOptions['sinks'] {
	const ports = () => ({
		fetch: (url: string, init: RequestInit) => fetch(url, init),
		now: Date.now()
	});
	return {
		reminders: {
			async deliver(effect) {
				enqueue(storage, env, 'reminder', effect);
				return { ok: true };
			}
		},
		process: {
			async enqueueRunIntent(effect) {
				enqueue(storage, env, 'recurring', effect);
			}
		},
		webPush: {
			async readSenderView() {
				try {
					return await readSenderView(pushConfig(env), ports());
				} catch {
					throw new Error('Web Push sender unavailable');
				}
			},
			send(target, { title, body, itemIds }) {
				return sendWebPush(pushConfig(env), ports(), {
					target,
					message: { title, body, needs: itemIds.length === 1 ? itemIds[0] : 'all' }
				});
			},
			reportDelivery({ delivered, gone }) {
				return reportPushDelivery(pushConfig(env), ports(), {
					delivered: [...delivered],
					gone: [...gone]
				});
			}
		}
	};
}
