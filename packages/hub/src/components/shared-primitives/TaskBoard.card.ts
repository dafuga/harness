import { canShowTaskDone, type DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';
import { projectName, taskColumn, taskColumns } from '../../lib/factories/tasksView';

const actionLabels = new Set(['Review', 'Answer', 'Play', 'Choose', 'Read']);

interface TaskCardHandlers {
	onOpen: (task: DuetTaskItem) => void;
	onDone?: (task: DuetTaskItem) => void;
	onResume?: (task: DuetTaskItem) => void;
}

/** What the shared task card shows for one task. */
export function taskCardView(task: DuetTaskItem, { onOpen, onDone, onResume }: TaskCardHandlers) {
	const column = taskColumn(task);
	return {
		id: task.id,
		title: task.title,
		project: projectName(task),
		time: task.timeLabel,
		status: task.modelLabel || task.stateLabel,
		tone: taskColumns.find(([id]) => id === column)?.[2] ?? '',
		context: task.commentContext?.trim() || undefined,
		summary: column === 'wait' ? task.summary : undefined,
		map: column === 'done' ? undefined : task.map,
		open: () => onOpen(task),
		action: cardAction(task, column, { onOpen, onDone, onResume })
	};
}

function cardAction(task: DuetTaskItem, column: string, { onOpen, onDone, onResume }: TaskCardHandlers) {
	if (column === 'paused' && onResume) return { label: 'Resume', run: () => onResume(task) };
	if (task.options?.length) {
		const first = task.options.length === 1 ? task.options[0].id : '';
		const label =
			task.actionLabel && actionLabels.has(task.actionLabel)
				? task.actionLabel
				: first === 'reopen'
					? 'Review'
					: first === 'play'
						? 'Play'
						: 'Choose';
		return { label, run: () => onOpen(task) };
	}
	if (canShowTaskDone(task) && onDone)
		return { label: 'Done', tone: 'ok' as const, run: () => onDone(task) };
	return undefined;
}
