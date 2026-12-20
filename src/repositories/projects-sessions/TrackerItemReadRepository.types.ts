// @harness-uid u_xba7ieg4je
import type {
	TrackerUrgentWorkstream,
	TrackerWorkstream
} from '../../utils/projects-sessions/trackerWorkstream.types';
import type { TrackerTaskType } from '../../utils/agents-providers/classifyTrackerTask.types';
import type { TrackerAttachment } from '../../utils/projects-sessions/trackerAttachment.types';
import type { TrackerItemPriority } from '../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type { TrackerAskOption } from '../../utils/projects-sessions/trackerAskOptions.types';
import type { TrackerCheckoutSpec } from '../../utils/projects-sessions/trackerCheckout.types';
import type { trackerItemFields } from '../../adapters/projects-sessions/TrackerSchemaAdapter';
import type { TrackerMapFields, TrackerMapProgressRow } from './TrackerMapProgressRepository.types';
import type {
	TrackerPlanning,
	TrackerStage
} from '../../utils/projects-sessions/trackerPlanning.types';

import type { TrackerRecurringProblem } from './tracker-item-read-repository/buildTrackerDigest.types';
export type { TrackerRecurringProblem } from './tracker-item-read-repository/buildTrackerDigest.types';

type OptionalFields = 'schedule_hold_reason' | 'schedule_never' | 'context_limit' | 'checkout';

type ItemFlags = 'needs_daniel' | 'resolved' | 'deleted';

export type TrackerItemRow = Omit<
	Record<(typeof trackerItemFields)[number], string | null>,
	ItemFlags | OptionalFields
> &
	Partial<Record<OptionalFields | keyof TrackerMapProgressRow, string | null>> &
	Record<ItemFlags, number> & {
		legacy_adapter_manual?: number | null;
		submitted_title?: string | null;
		id: string;
		updated_at: string | null;
		clocks: string;
		area_claim?: string | null;
		chased_clock?: string | null;
		chased_by?: string | null;
		chased_reason?: string | null;
		chased_count?: number | null;
	};

type TrackerChase = {
	chased_at?: string;
	chased_by?: string | null;
	chased_reason?: string | null;
	chased_count?: number;
};

export type TrackerItemListFilters = {
	status?: string;
	stage?: string;
	kind?: string;
	owner?: string;
	agent?: string;
	parent?: string;
	flagged?: boolean | string;
	chased?: boolean | string;
	recurring?: boolean | string;
	limit?: number | string;
};

export type TrackerItemNote = { at: string; node: string | null; text: string };

type TrackerItemDetailFields =
	| 'id'
	| 'kind'
	| 'title'
	| 'status'
	| 'due'
	| 'remind_at'
	| 'owner'
	| 'agent'
	| 'parent'
	| 'notes'
	| 'question'
	| 'answer'
	| 'answered_at'
	| 'answered_by'
	| 'created_at'
	| 'created_by'
	| 'updated_at';

type TrackerNextStep = { next_step?: string; parked_until?: string };

export type TrackerItem = Pick<TrackerItemRow, TrackerItemDetailFields> & {
	priority: TrackerItemPriority;
} & TrackerNextStep &
	TrackerChase &
	TrackerMapFields & {
		stage: TrackerStage;
		planning: TrackerPlanning;
		start?: string | null;
		blocked_reason: string | null;
		/** Structured dependency wait, present only while blocked on an upstream item. */
		blocked_on?: string | null;
		blocked_owner?: string | null;
		blocked_recheck_at?: string | null;
		/** Since when the item waits for a decision on `blocked_on`, not for it to finish. */
		blocked_approval?: string | null;
		ignored_reason?: string | null;
		ignored_by?: string | null;
		ignored_at?: string | null;
		ignored_until?: string | null;
		auto: string | null;
		project: string | null;
		repo: string | null;
		checkout?: TrackerCheckoutSpec;
		computer: string | null;
		launch_target: string | null;
		launch_source: string | null;
		launch_pick: string | null;
		schedule_off: boolean;
		schedule_hold?: { reason: string; until: string | null };
		schedule_status: string | null;
		model: string | null;
		context_limit?: number | null;
		/** The model last named with --model; while it equals `model` it always wins. */
		explicit_model?: string;
		/** Set with --kind or inferred from the title and brief; only work items have one. */
		task_type?: TrackerTaskType;
		task_type_inferred?: boolean;
		sensitive: boolean;
		recurring: boolean;
		every: string | null;
		every_tz: string | null;
		occurrence: string | null;
		last_result: unknown;
		missed: string | null;
		adapter_instructions?: string;
		area_claim?: string;
		workstream?: TrackerWorkstream;
		notes_log: TrackerItemNote[];
		/** When the open ask with choices was raised. */
		asked_at?: string;
		options?: TrackerAskOption[];
		confirm?: string;
		/** Documents of the ask; their text is read one at a time. */
		attachments?: TrackerAttachment[];
		answer_option?: number;
		answer_origin?: string;
		needs_daniel: boolean;
		resolved: boolean;
		/** Set while an ask is held from Daniel. */
		review_status?: string;
		/** Chief of Staff answered privately; read it with `tracker review`. */
		chief_answered?: boolean;
		callback: { target: string; node?: unknown } | null;
		deleted: boolean;
	};

export type TrackerDigestItem = Pick<
	TrackerItem,
	| 'id'
	| 'kind'
	| 'title'
	| 'status'
	| 'stage'
	| 'priority'
	| 'blocked_reason'
	| 'needs_daniel'
	| 'due'
	| 'owner'
	| 'agent'
	| 'question'
	| 'created_by'
	| 'updated_at'
> &
	TrackerChase &
	Partial<Pick<TrackerItem, 'options' | 'confirm' | 'review_status'>> &
	TrackerNextStep & {
		project?: string;
		remind_at?: string;
		asked_at?: string;
		waiting_minutes?: number;
	};

export type TrackerDigestGroups = {
	blocked: TrackerDigestItem[];
	needs_daniel: TrackerDigestItem[];
	/** Open structured asks, the only decisions shown to Daniel, oldest first, including finished and blocked items. */
	daniel_decisions: TrackerDigestItem[];
	/** Open flags raised by watchdog and idle-session alerts for Chief of Staff, oldest first. */
	pings: TrackerDigestItem[];
	/** Other open flags without answerable choices, for Chief of Staff to rewrite or clear, oldest first. */
	needs_options: TrackerDigestItem[];
	overdue: TrackerDigestItem[];
	due_today: TrackerDigestItem[];
	recurring_missed: TrackerRecurringProblem[];
	chased_7d: TrackerDigestItem[];
	/** Open work without a scheduled time, launch request or active run. */
	open_not_queued: TrackerDigestItem[];
	launch_holds: (TrackerDigestItem & { reason: string; until: string | null })[];
	queued: (TrackerDigestItem & {
		requested_at: string;
		waiting_minutes: number;
		computer: string | null;
	})[];
};

type TrackerStatusCounts = { in_progress: number; blocked: number; open: number };

export type TrackerProjectStatus = TrackerStatusCounts & {
	project: string;
	/** Phase 4 module workers already included in this project's counts. */
	phase4_workers: TrackerStatusCounts & { total: number };
	eta?: { id: string; due: string; overdue: boolean };
	latest_note?: { id: string; at: string; text: string };
};

export type TrackerDigest = TrackerDigestGroups & {
	/** Operational review for Chief of Staff, independent of Daniel decisions. */
	urgent_workstreams?: TrackerUrgentWorkstream[];
	projects: TrackerProjectStatus[];
	/** Every action only Daniel can take: open decisions, then unflagged blockers waiting on Daniel. */
	to_unblock: TrackerDigestItem[];
	/** Items awaiting Chief of Staff review, blocked on CoS, or blocked on an already-done item. */
	blocked_on_cos: TrackerDigestItem[];
	generated_at: string;
	local_time: string;
	today: string;
	counts: Record<keyof TrackerDigestGroups, number> & {
		/** Daniel decisions that have waited at least a day. */
		stale_decisions: number;
		projects: number;
		to_unblock: number;
		blocked_on_cos: number;
	};
};
