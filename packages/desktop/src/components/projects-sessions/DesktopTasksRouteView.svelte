<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { duetTasksExample } from '$hub/built/components/tasks-duet/duetTasks.examples';
	import {
		canShowTaskDone,
		type DuetTaskItem
	} from '$hub/built/components/tasks-duet/duetTasks.types';
	import HubTasksDuetPage from '$hub/built/pages/HubTasksDuetPage.svelte';

	let desktopSplit = $state(true);
	let doneIds = $state<string[]>([]);
	let undoBanner = $state<{ taskId: string; title: string } | null>(null);
	let tasks = $derived(duetTasksExample.filter((item) => !doneIds.includes(item.id)));

	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia('(min-width: 900px)');
		const update = () => (desktopSplit = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});

	function handleDone(task: DuetTaskItem) {
		if (!canShowTaskDone(task)) return;
		doneIds = [...doneIds, task.id];
		undoBanner = { taskId: task.id, title: task.title };
	}

	function handleUndo(taskId: string) {
		doneIds = doneIds.filter((id) => id !== taskId);
		undoBanner = null;
	}
</script>

<svelte:head><title>Tasks · Harness</title></svelte:head>
<HubTasksDuetPage {tasks} {desktopSplit} {undoBanner} onDone={handleDone} onUndoDone={handleUndo} />
