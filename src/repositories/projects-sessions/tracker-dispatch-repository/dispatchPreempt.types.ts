// @harness-uid u_rm4fhyiedr
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import type { TrackerRankableItem } from '../../../utils/projects-sessions/trackerPriorityRank';

export interface PreemptibleRun {
	run: TrackerRunReceipt;
	item: TrackerRankableItem;
	startedAt: number;
}

export interface JoinedRunningRow {
	run_id: number;
	item_id: string;
	auto_token: string;
	attempt: number;
	rung: string;
	cli: TrackerRunReceipt['cli'];
	model: string;
	effort: string | null;
	pinned: number;
	kind: string;
	project: string | null;
	reason: string;
	state: TrackerRunReceipt['state'];
	outcome: TrackerRunReceipt['outcome'];
	failure_reason: string | null;
	queued_at: number;
	started_at: number | null;
	ended_at: number | null;
	resumed_at: number | null;
	eta_at: number | null;
	kill_at: number | null;
	session_id: string | null;
	exit_code: number | null;
	escalated_from: number | null;
	redone_by: number | null;
	input_tokens: number | null;
	output_tokens: number | null;
	cache_read_tokens: number | null;
	cache_write_tokens: number | null;
	cost_usd: number | null;
	credits_balance: number | null;
	tmux: string | null;
	source_repo: string | null;
	session_name: string | null;
	task_type: string | null;
	reservation: string;
	item_priority: string | null;
	item_title: string | null;
	item_notes: string | null;
	item_parent: string | null;
	item_project: string | null;
	item_agent: string | null;
	item_repo: string | null;
	item_kind: string | null;
	item_clocks: string | null;
	item_created_at: string | null;
	item_due: string | null;
}
