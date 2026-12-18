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
	options?: DuetTaskOption[];
	steps?: DuetTaskStep[];
	messages?: DuetTaskMessage[];
}
