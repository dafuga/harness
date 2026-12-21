import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

export type ParityVerdictFile = {
	checkedAt?: string;
	items?: Record<string, { mode?: string; ready?: boolean; blockers?: string[] }>;
};

export type ParityEntry = NonNullable<ParityVerdictFile['items']>[string];

export type LaunchWaitItem = Pick<
	TrackerItem,
	| 'id'
	| 'auto'
	| 'deleted'
	| 'status'
	| 'kind'
	| 'blocked_reason'
	| 'launch_target'
	| 'computer'
	| 'needs_daniel'
	| 'resolved'
	| 'review_status'
>;

export type LaunchWaitRow = {
	id: string;
	auto: string | null;
	deleted: number;
	status: string | null;
	kind: string | null;
	blocked_reason: string | null;
	launch_target: string | null;
	computer: string | null;
	needs_daniel: number;
	resolved: number;
	chief_review: string | null;
	chief_answer: string | null;
};
