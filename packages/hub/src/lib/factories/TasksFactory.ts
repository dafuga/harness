import type { DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';
import { builtTasksDuetView } from '../../components/projects-sessions/builtTasksDuetView';
import type { BuiltTasksDuetInput } from '../../components/projects-sessions/builtTasksDuetView.types';
import type { TaskBoardState, TaskSelection } from './TasksFactory.types';

/** Both the board and the panel consume the same authorized projection. */
export function projectTaskBoard(input: BuiltTasksDuetInput, state: TaskBoardState) {
	const answered = new Set(state.answeredIds);
	const done = new Set(state.doneIds);
	const openAsks = input.openAsks.filter((ask) => !answered.has(ask.itemId));
	return builtTasksDuetView({ ...input, openAsks })
		.filter((item) => item.scope !== 'work' || !done.has(item.id))
		.map((item) => {
			if (item.scope !== 'work') return item;
			const added = state.localReplies[item.id];
			if (!added?.length) return item;
			const messages = item.messages ?? [];
			const known = new Set(messages.map((message) => message.id));
			return {
				...item,
				messages: [...messages, ...added.filter((message) => !known.has(message.id))]
			};
		});
}

export function openTaskCount(input: BuiltTasksDuetInput) {
	return builtTasksDuetView(input).filter((task) => task.state !== 'done').length;
}

/** A scope change cannot leave a hidden task open. Phones return to the list. */
export function resolveTaskDetail({ tasks, scope, selectedId, desktopSplit }: TaskSelection) {
	const visibleTasks = scope === 'all' ? tasks : tasks.filter((task) => task.scope === scope);
	const match = visibleTasks.findIndex((task) => task.id === selectedId);
	const selectedIndex = match < 0 && desktopSplit && visibleTasks.length ? 0 : match;
	return { visibleTasks, selectedIndex, selectedTask: visibleTasks[selectedIndex] ?? null };
}

export const taskColumns = [
	['needs', 'Needs you', 'warn'],
	['todo', 'To do', ''],
	['doing', 'In progress', 'info'],
	['wait', 'Waiting', ''],
	['paused', 'Paused', ''],
	['done', 'Done', 'ok']
] as const;

export function taskColumn(task: DuetTaskItem) {
	if (task.state === 'done') return 'done';
	if (task.paused) return 'paused';
	if (task.state === 'ready' || task.state === 'needs-input') return 'needs';
	if (task.state === 'working') return 'doing';
	return task.state === 'scheduled' || task.stateLabel === 'To do' ? 'todo' : 'wait';
}

export function projectName(task: DuetTaskItem) {
	return task.project?.trim() || (task.scope === 'personal' ? 'Personal' : 'Work');
}

export function filterTaskBoard(tasks: DuetTaskItem[], project: string | null, query: string) {
	const search = query.toLowerCase().trim();
	const projects = [...new Set(tasks.map(projectName))];
	const selected = project && projects.includes(project) ? project : null;
	const rows = tasks.filter(
		(t) =>
			(!selected || projectName(t) === selected) &&
			[t.title, t.summary, t.modelLabel, projectName(t)].some((text) =>
				text?.toLowerCase().includes(search)
			)
	);
	const columns = taskColumns.map(([id, label, tone]) => ({
		id,
		label,
		tone,
		tasks: rows.filter((t) => taskColumn(t) === id)
	}));
	const open = rows.filter((t) => t.state !== 'done');
	const count = new Set(open.map(projectName)).size;
	const summary =
		open.length +
		' open ' +
		(selected ? 'in ' + selected : 'across ' + count + (count === 1 ? ' project' : ' projects'));
	return { projects, selected, columns, summary, rows };
}
