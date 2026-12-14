import type { TaskStatus } from './TasksData';

export interface MappedRows<T> {
	rows: T[];
	skipped: number;
}

export interface SyncTaskRow {
	id: string;
	title: string;
	status: TaskStatus;
	project: string | null;
	assignedAgent: string | null;
	assignedAt: number | null;
	latestNote: string | null;
	latestNoteAt: number | null;
	updatedAt: number;
}
