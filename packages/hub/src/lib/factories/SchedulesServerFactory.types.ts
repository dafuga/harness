import type { TimerDispatcherOptions } from '../../../../tracker-hub/src/lib/projects-sessions/timers/timerInternals.types';

/** Bound once by the account's Durable Object, never deserialized from a request. */
export interface ScheduleTimerBinding extends Pick<
	TimerDispatcherOptions,
	'storage' | 'store' | 'fence'
> {
	readonly ownerId: string;
	readonly dbId: string;
	readonly sinks: Pick<TimerDispatcherOptions['sinks'], 'process' | 'reminders'>;
}
