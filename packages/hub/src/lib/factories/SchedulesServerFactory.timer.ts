import { runRecurringJob } from '../../../../tracker-hub/src/lib/projects-sessions/timers/recurringJob';
import { runRemindersJob } from '../../../../tracker-hub/src/lib/projects-sessions/timers/remindersJob';
import type { ScheduleTimerBinding } from './SchedulesServerFactory.types';

/**
 * Use inside the existing serialized alarm after ignore expiry. Its operation count
 * reserves the first HLC counters. Keep the two worker generations independent.
 * Effects count durable pickups, never completion of a remote run.
 */
export function createSchedulesTimer(binding: ScheduleTimerBinding) {
	let running = false;
	return async function tick(actorId: string, now: number, firstCounter: number) {
		const { ownerId, dbId, store, fence, storage, sinks } = binding;
		if (!ownerId?.trim() || ownerId !== actorId || !dbId?.trim() || store.dbId !== dbId)
			throw new Error('Schedule scope mismatch');
		checkClock(now, firstCounter);
		if (running) return null;
		running = true;
		try {
			const deps = { sql: storage.sql, store, fence, now };
			const recurring = await runRecurringJob({ ...deps, sink: sinks.process }, firstCounter);
			const reminders = await runRemindersJob({ ...deps, sink: sinks.reminders });
			return { recurring, reminders };
		} finally {
			running = false;
		}
	};
}

function checkClock(now: number, firstCounter: number) {
	if (
		!Number.isSafeInteger(now) ||
		!Number.isFinite(new Date(now).valueOf()) ||
		!Number.isSafeInteger(firstCounter) ||
		firstCounter < 0
	)
		throw new Error('Invalid schedule clock');
}
