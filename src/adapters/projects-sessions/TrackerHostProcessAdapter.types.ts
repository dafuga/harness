// @harness-uid u_ucbos7kmyv
export type TrackerHostProcessOperation =
	| 'inspect'
	| 'start'
	| 'watchdog-scan'
	| 'watchdog-nudge'
	| 'watchdog-cos'
	| 'adapter-issues'
	| 'adapter-issue'
	| 'adapter-timeline'
	| 'adapter-comments'
	| 'adapter-mark-tracked'
	| 'adapter-wayfinder';

export type TrackerHostFailureCause =
	| 'spawn'
	| 'timeout'
	| 'open-pipes'
	| 'output-limit'
	| 'cancelled'
	| 'signal'
	| 'stdin-error'
	| 'stream-error'
	| 'nonzero-exit'
	| 'invalid-json';

export type TrackerHostFailurePhase =
	| 'host-command'
	| 'host-driver'
	| 'host-start'
	| 'provider-check'
	| 'checkout'
	| 'tmux-launch'
	| 'trust-confirm'
	| 'tmux-probe';

export interface TrackerHostFailureDiagnostic {
	phase?: TrackerHostFailurePhase;
	cause?: TrackerHostFailureCause;
}
