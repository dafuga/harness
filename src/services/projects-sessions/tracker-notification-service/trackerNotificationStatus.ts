// @harness-uid u_vqnqshfas2
import type { TrackerNotificationOptions } from '../TrackerNotificationService.types';
import type { OutboxRow } from './notificationState.types';
import { outboxCounts } from './outboxHistory';

export function trackerNotificationStatus(options: TrackerNotificationOptions) {
	const { role, webhook, queue, destinations, now } = options;
	const chiefOfStaff =
		options.chiefOfStaff && destinations.available(options.chiefOfStaff)
			? ('configured' as const)
			: ('not configured' as const);
	if (role !== 'hub' || !webhook) {
		const note =
			role === 'hub' ? 'webhook sender is disabled' : 'only the hub sends webhook events';
		return { chiefOfStaff, webhook: { sender: false, note } };
	}
	return queue.update((state) => {
		const { flags, paused } = state;
		const { counts, lastSent } = outboxCounts(state);
		const stuck = stuckRows(state.outbox.values(), now());
		const routes = Object.entries(webhook.routes ?? {}).map(([name, route]) => ({
			name,
			ready: destinations.available(route.destination)
		}));
		return {
			chiefOfStaff,
			webhook: {
				sender: true,
				configured: destinations.available(webhook.destination),
				outbox: counts,
				active_escalations: Array.from(flags.values()).filter(({ status }) => status === 'active')
					.length,
				paused: paused ?? false,
				last_sent_at: lastSent ? new Date(lastSent).toISOString() : null,
				stuck,
				routes,
				reminder_times: webhook.reminderTimes ?? null
			}
		};
	});
}

function stuckRows(rows: Iterable<OutboxRow>, now: number) {
	const cutoff = now - 3600_000;
	let stuck = 0;
	for (const row of rows)
		if (row.status === 'pending' && row.attempts >= 3 && row.createdAt < cutoff) stuck++;
	return stuck;
}
