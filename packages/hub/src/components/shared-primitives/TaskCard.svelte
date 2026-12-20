<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_7w6q2ctb5t -->
<script lang="ts">
	import TaskCard from '$reports/components/projects-sessions/hub-home/TaskCard.svelte';
	import {
		canShowTaskDone,
		type DuetTaskItem
	} from '../../built/components/tasks-duet/duetTasks.types';
	import { projectName, taskColumn, taskColumns } from '../../lib/factories/TasksFactory';
	let {
		task,
		layout = 'card',
		selected = false,
		onOpen,
		onDone,
		onResume
	}: {
		task: DuetTaskItem;
		layout?: 'card' | 'row';
		selected?: boolean;
		onOpen: (t: DuetTaskItem) => void;
		onDone?: (t: DuetTaskItem) => void;
		onResume?: (t: DuetTaskItem) => void;
	} = $props();
	const column = $derived(taskColumn(task));
	const tone = $derived(taskColumns.find(([id]) => id === column)?.[2] ?? '');

	const action = $derived.by(() => {
		if (column === 'paused' && onResume) return { label: 'Resume', run: () => onResume?.(task) };
		if (task.options?.length)
			return {
				label: task.options.length === 1 && task.options[0].id === 'reopen' ? 'Review' : 'Choose',
				run: () => onOpen(task)
			};
		if (canShowTaskDone(task) && onDone)
			return { label: 'Done', tone: 'ok' as const, run: () => onDone?.(task) };
		return undefined;
	});
</script>

<TaskCard
	id={task.id}
	title={task.title}
	project={projectName(task)}
	time={task.timeLabel}
	status={task.modelLabel || task.stateLabel}
	{tone}
	{layout}
	{selected}
	summary={column === 'wait' ? task.summary : undefined}
	open={() => onOpen(task)}
	{action}
/>
