// @harness-uid u_xba7ieg4je
import type {
	TrackerWorkstreamEvidence,
	TrackerWorkstreamStep
} from '../../../utils/projects-sessions/trackerWorkstream.types';

export type WorkstreamRow = {
	id: string;
	title: string;
	owner: string | null;
	status: string;
	priority: string | null;
	created_at: string;
	blocked_reason: string | null;
	workstream: string | null;
};

export type WorkstreamJournalRow = {
	hlc: string;
	status: string | null;
	blocked_reason: string | null;
	workstream_evidence: string | null;
	note: string | null;
};

export type WorkstreamStepState = TrackerWorkstreamStep & {
	row: WorkstreamRow | undefined;
	evidence: TrackerWorkstreamEvidence[];
	completed?: TrackerWorkstreamEvidence;
	blocker?: { id: string; at: number; reason: string };
};

export type WorkstreamHistory = {
	status: string | null;
	evidence: TrackerWorkstreamEvidence[];
	seen: Set<string>;
	blockedAt?: number;
	completed?: TrackerWorkstreamEvidence;
};
