<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { duetTasksExample } from '$hub/built/components/tasks-duet/duetTasks.examples';
	import HubTasksDuetPage from '$hub/built/pages/HubTasksDuetPage.svelte';

	let desktopSplit = $state(true);

	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia('(min-width: 900px)');
		const update = () => (desktopSplit = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});
</script>

<svelte:head><title>Tasks · Harness</title></svelte:head>
<HubTasksDuetPage tasks={duetTasksExample} {desktopSplit} />
