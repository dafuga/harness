import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
import type { DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';
import { builtTasksDuetView } from '../../components/projects-sessions/builtTasksDuetView';
import type { BuiltTasksDuetInput } from '../../components/projects-sessions/builtTasksDuetView.types';
import type { TaskBoardState } from './TasksFactory.types';

/** Both the board and the panel consume the same authorized projection. */
export function projectTaskBoard(
	input: BuiltTasksDuetInput,
	state: TaskBoardState,
	privateRows: readonly DuetTaskItem[] = []
) {
	const answered = new Set(state.answeredIds);
	const done = new Set(state.doneIds);
	const openAsks = input.openAsks.filter((ask) => !answered.has(ask.itemId));
	const projected = builtTasksDuetView({ ...input, openAsks })
		.filter((item) => item.scope !== 'work' || !done.has(item.id))
		.map((item) => {
			const replies = item.scope === 'work' ? state.localReplies[item.id] : undefined;
			if (!replies?.length) return item;
			const messages = item.messages ?? [];
			const known = new Set(messages.map((m) => m.id));
			return { ...item, messages: [...messages, ...replies.filter((m) => !known.has(m.id))] };
		});
	if (input.scope !== 'personal') return projected;
	const ids = new Set(projected.map((item) => item.id));
	return projected.concat(
		privateRows.filter((r) => r.scope === 'personal' && !ids.has(r.id) && ids.add(r.id))
	);
}

export const taskColumns = [
	['needs', 'Needs you', 'warn'],
	['todo', 'To do', ''],
	['doing', 'In progress', 'info'],
	['wait', 'Waiting', ''],
	['paused', 'Paused', ''],
	['done', 'Done', 'ok']
] as const;

const stateColumns = { 'needs-input': 'needs', working: 'doing', scheduled: 'todo' } as const;
export function taskColumn(task: DuetTaskItem): (typeof taskColumns)[number][0] {
	if (task.state === 'done') return 'done';
	if (task.paused) return 'paused';
	if (task.state === 'ready')
		return task.scope === 'personal' && task.stateLabel === 'To do' ? 'todo' : 'needs';
	if (Object.hasOwn(stateColumns, task.state))
		return stateColumns[task.state as keyof typeof stateColumns];
	return task.stateLabel === 'To do' ? 'todo' : 'wait';
}

export function projectName(task: DuetTaskItem) {
	return formatProjectName(task.project) || (task.scope === 'personal' ? 'Personal' : 'Work');
}

export function filterTaskBoard(tasks: DuetTaskItem[], project: string | null, query: string) {
	const search = query.toLowerCase().trim();
	const projects = [...new Set(tasks.map(projectName))];
	const selected = project && projects.includes(project) ? project : null;
	const rows = tasks.filter(
		(t) =>
			(!selected || projectName(t) === selected) &&
			[t.title, t.summary, t.modelLabel, t.commentContext, projectName(t)].some((text) =>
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
