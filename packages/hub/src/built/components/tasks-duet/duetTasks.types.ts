export type DuetTaskState = 'needs-input' | 'ready' | 'working' | 'waiting' | 'scheduled' | 'done';

export type DuetTaskSectionId = 'important' | 'scheduled' | 'resolved' | 'archived';

export type DuetTaskScope = 'work' | 'personal' | 'all';

export interface DuetTaskOption {
	id: string;
	label: string;
	explanation: string;
	recommended?: boolean;
}

export interface DuetTaskStep {
	id: string;
	label: string;
	status: 'done' | 'current' | 'pending';
	detail?: string;
}

export interface DuetTaskMessage {
	id: string;
	sender: 'user' | 'agent';
	author: string;
	text: string;
	time: string;
}

export const DUET_TASK_SECTIONS: ReadonlyArray<{ id: DuetTaskSectionId; title: string }> = [
	{ id: 'important', title: 'Important' },
	{ id: 'scheduled', title: 'Scheduled' },
	{ id: 'resolved', title: 'Resolved' },
	{ id: 'archived', title: 'Archived' }
];

export interface DuetTaskItem {
	project?: string;
	taskVersion?: string;
	paused?: boolean;
	id: string;
	title: string;
	summary: string;
	scope: 'work' | 'personal';
	section: DuetTaskSectionId;
	state: DuetTaskState;
	stateLabel: string;
	nextStep: string;
	timeLabel: string;
	updatedLabel: string;
	/** Model badge in the card meta line, e.g. "Gemini Neon · running" or "Astra · planned". */
	modelLabel?: string;
	/** Comment-origin line shown beneath the model line, e.g. "From your comment on Staging". */
	commentContext?: string;
	/** Primary button label override for a task card (e.g. "Play" for chess). */
	actionLabel?: 'Review' | 'Answer' | 'Play' | 'Choose' | 'Read';
	/** Explicit Done eligibility override; false hides Done even on otherwise ready tasks. */
	canDone?: boolean;
	options?: DuetTaskOption[];
	steps?: DuetTaskStep[];
	messages?: DuetTaskMessage[];
	map?: { state: 'on' | 'offer'; tk?: { s: string }[] };
}

/**
 * Show Done only on tasks that need the user (Daniel) to do something
 * (ready-for-you or needs-input without open choices), never on agent-run,
 * working, waiting/blocked, scheduled, or already-done tasks.
 */
export function canShowTaskDone(task: DuetTaskItem): boolean {
	if (task.canDone === false) return false;
	if (task.options && task.options.length > 0) return false;
	return task.state === 'ready' || task.state === 'needs-input';
}
