import { workerWebPush } from './workerWebPush';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import type { TimerDispatcherOptions } from './timerInternals.types';
import type { RecurringRunIntent, ReminderDelivery } from './timers.types';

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
		webPush: workerWebPush(env)
	};
}
