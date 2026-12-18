import type { DuetTaskItem, DuetTaskScope } from '../components/tasks-duet/duetTasks.types';

export interface HubTasksDuetPageProps {
	tasks: DuetTaskItem[];
	scope?: DuetTaskScope;
	splitWorkPersonal?: boolean;
	desktopSplit?: boolean;
	selectedId?: string | null;
	undoBanner?: { taskId: string; title: string } | null;
	onScopeChange?: (scope: DuetTaskScope) => void;
	onSelectTask?: (task: DuetTaskItem | null) => void;
	onAddTask?: (text: string) => void;
	onChooseOption?: (task: DuetTaskItem, optionId: string) => void;
	onDone?: (task: DuetTaskItem) => void;
	onUndoDone?: (taskId: string) => void;
	onReply?: (task: DuetTaskItem, text: string) => void;
}
