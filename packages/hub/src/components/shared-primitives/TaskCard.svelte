<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_7w6q2ctb5t -->
<script lang="ts">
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
</script>

<hx-article
	class={'tc' + (layout === 'row' ? ' compact' : '') + (selected ? ' sel' : '')}
	data-part="TaskCard"
	data-harness-component="task-card"
>
	<hx-div class="top"
		><hx-span class="pill">{projectName(task)}</hx-span><hx-span class="sp"
		></hx-span>{task.timeLabel}</hx-div
	>
	<hx-button type="button" class="ttl" onclick={() => onOpen(task)}>{task.title}</hx-button>
	<hx-div class="model"
		><hx-i class={'dot ' + tone}></hx-i>{task.modelLabel || task.stateLabel}</hx-div
	>
	{#if column === 'wait' && task.summary}<hx-div class="mut">{task.summary}</hx-div>{/if}
	{#if column === 'paused' && onResume}
		<hx-button type="button" class="btn sm" onclick={() => onResume?.(task)}>Resume</hx-button>
	{:else if task.options?.length}
		<hx-button type="button" class="btn sm" onclick={() => onOpen(task)}
			>{task.options.length === 1 && task.options[0].id === 'reopen'
				? 'Review'
				: 'Choose'}</hx-button
		>
	{:else if canShowTaskDone(task) && onDone}
		<hx-button type="button" class="btn sm ok" onclick={() => onDone?.(task)}>Done</hx-button>
	{/if}
</hx-article>
