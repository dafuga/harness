// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchEvent,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';

export type RunClock = { policy: TrackerDispatchPolicy; now: number };

export type RunHandler = (
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: TrackerDispatchEvent,
	clock: RunClock
) => TrackerDispatchDecision;
