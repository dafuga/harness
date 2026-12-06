// @harness-uid u_xba7ieg4je
import type { TrackerDigestItem, TrackerRecurringProblem } from './TrackerItemReadRepository.types';
import type { TrackerUrgentWorkstream } from '../../utils/projects-sessions/trackerWorkstream.types';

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
