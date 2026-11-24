// @harness-uid u_rzpjc6wqqy
import type { TaskSelection } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type {
	TrackerDispatchOutcome,
	TrackerLaunchSource
} from '../TrackerDispatcherService.types';

/** Usage fields are supplied by the runner's receipt reader. Costs are recorded as supplied. */
export interface TrackerReceiptUsage {
	input_tokens?: number | null;
	output_tokens?: number | null;
	cache_read_tokens?: number | null;
	cache_write_tokens?: number | null;
	cost_usd?: number | null;
	credits_balance?: string | null;
}

/** Legacy run columns keep these receipts consumable by the Tracker analytics adapter. */
export interface TrackerRunReceipt extends TrackerReceiptUsage {
	node: string;
	id: number;
	item_id: string;
	auto_token: string;
	launch_source: TrackerLaunchSource;
	attempt: number;
	escalated_from: number | null;
	rung: string;
	cli: TaskSelection['provider'] | 'none';
	model: string;
	effort: string | null;
	pinned: boolean;
	kind: string | null;
	project: string | null;
	reason: string | null;
	state: 'queued' | 'running' | 'verifying' | 'finished';
	outcome: TrackerDispatchOutcome | null;
	failure_reason: string | null;
	exit_code?: number | null;
	queued_at: number;
	dispatch_at?: number;
	started_at: number | null;
	ended_at: number | null;
	resumed_at?: number;
	eta_at: number | null;
	verificationFor?: string;
	kill_at?: number;
	session_id?: string | null;
	tmux?: string | null;
	/** Host process identity for an adopted legacy receipt. */
	host_session_id?: string;
	redone_by?: string;
	/** Set when an operator requests a graceful stop of this exact generation. */
	stop_requested_at?: number;
	/** Set once the graceful interrupt reached the exact pane, so reconciliation never repeats it. */
	stop_signalled_at?: number;
	stop_reason?: string | null;
	/** Set only after a separate escalation confirmation; the runner then force-closes the exact pane. */
	stop_escalated_at?: number;
	/** The session was still live after escalation; the run stays open until it is observed exited. */
	stop_residual?: boolean;
	revision: number;
}

export interface TrackerSessionEvidence {
	key: string;
	id: string;
	state: 'live' | 'exited' | 'lost';
	startedAt: number;
	tmux?: string;
}

export type TrackerDispatchEvent =
	| { type: 'session'; session: TrackerSessionEvidence }
	| {
			type: 'monitor';
			session: 'live' | 'exited' | 'lost' | 'unknown';
			activityAt?: number;
			exitCode?: number | null;
			verify?: boolean;
			idleReview?: boolean;
			usage?: TrackerReceiptUsage;
	  }
	| { type: 'startup-failed'; reason: string; exitCode?: number | null }
	| { type: 'never-started' }
	| { type: 'verified'; passed: boolean; reason?: string; usage?: TrackerReceiptUsage }
	| { type: 'resume'; session: TrackerSessionEvidence }
	| { type: 'reject'; reason: string }
	| { type: 'stop-request'; reason: string }
	| { type: 'stop-signalled' }
	| { type: 'stop-escalate'; confirmed: boolean }
	| { type: 'stop-resume' };
