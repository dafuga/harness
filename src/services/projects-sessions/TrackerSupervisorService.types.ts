// @harness-uid u_46eur7qage
import type { TrackerNativeRuntimeService } from './TrackerNativeRuntimeService';
import type { DetachedCheckPort } from './tracker-supervisor-service/detachedCheck.types';
import type { SharedCheckDependencyRecheckPort } from './tracker-supervisor-service/sharedCheckDependencyRecheck.types';
export type TrackerSupervisorWorker =
	| 'adapter'
	| 'agent-controls'
	| 'backup'
	| 'check-handoff'
	| 'chief-review'
	| 'dependency-release'
	| 'detached-check'
	| 'electron'
	| 'dispatch'
	| 'ignore-expiry'
	| 'maps'
	| 'messages'
	| 'notifications'
	| 'recurring'
	| 'shared-check-recheck'
	| 'telemetry'
	| 'sealedSync'
	| 'watchdog'
	| 'web_push';

export interface TrackerSupervisorOptions {
	ownsJob?: (job: string) => boolean;
	admitted?: () => boolean;
	jobs?:
		| false
		| {
				run(signal: AbortSignal): Promise<void>;
				current(path: string): TrackerNativeRuntimeService | undefined;
		  };
	now?: () => number;
	intervalMs?: number;
	ticks?: Partial<Record<TrackerSupervisorWorker, (signal: AbortSignal) => Promise<void>>>;
	onError?(worker: TrackerSupervisorWorker, error: unknown): void;
	views?: () => Partial<TrackerSupervisorViews>;
	sharedCheckRecheck?: SharedCheckDependencyRecheckPort;
	detachedChecks?: DetachedCheckPort;
}

export interface TrackerSupervisorViews {
	chief_of_staff: 'configured' | 'not configured';
	backup: unknown;
	machines: readonly unknown[];
	webhook: unknown;
	jobs: unknown;
	adapters: { runner: string | null; active: boolean };
	autolaunch: { enabled: boolean; active_runs: number; computers: unknown; stuck: unknown };
	quiet_hours: unknown;
	sync: Record<string, unknown>;
}
