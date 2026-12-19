import type {
	DuetTaskItem,
	DuetTaskMessage,
	DuetTaskScope
} from '../../built/components/tasks-duet/duetTasks.types';

export interface TaskBoardState {
	doneIds: readonly string[];
	answeredIds: readonly string[];
	localReplies: Record<string, DuetTaskMessage[]>;
}

export interface TaskSelection {
	tasks: DuetTaskItem[];
	scope: DuetTaskScope;
	selectedId: string | null;
	desktopSplit: boolean;
}
