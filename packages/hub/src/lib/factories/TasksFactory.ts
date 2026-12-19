import { builtTasksDuetView } from '../../components/projects-sessions/builtTasksDuetView';
import type { BuiltTasksDuetInput } from '../../components/projects-sessions/builtTasksDuetView.types';
import type { TaskBoardState, TaskSelection } from './TasksFactory.types';

/** Both the board and the panel consume the same authorized projection. */
export function projectTaskBoard(input: BuiltTasksDuetInput, state: TaskBoardState) {
	const answered = new Set(state.answeredIds);
	const done = new Set(state.doneIds);
	const openAsks = input.openAsks.filter((ask) => !answered.has(ask.itemId));
	return builtTasksDuetView({ ...input, openAsks })
		.filter((item) => !done.has(item.id))
		.map((item) => {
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

/** A scope change cannot leave a hidden task open. Phones return to the list. */
export function resolveTaskDetail({ tasks, scope, selectedId, desktopSplit }: TaskSelection) {
	const visibleTasks = scope === 'all' ? tasks : tasks.filter((task) => task.scope === scope);
	const match = visibleTasks.findIndex((task) => task.id === selectedId);
	const selectedIndex = match < 0 && desktopSplit && visibleTasks.length ? 0 : match;
	return { visibleTasks, selectedIndex, selectedTask: visibleTasks[selectedIndex] ?? null };
}
