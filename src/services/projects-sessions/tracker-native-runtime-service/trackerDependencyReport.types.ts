import type { TrackerDependencyWait } from './trackerDependencyWaits.types';

/** How a stall report maps onto a dependency wait: stay silent, alert the owner, or evaluate. */
export type DependencyReportRoute =
	| { kind: 'silent' }
	| { kind: 'unresolved'; ref: string }
	| { kind: 'wait'; wait: TrackerDependencyWait };
