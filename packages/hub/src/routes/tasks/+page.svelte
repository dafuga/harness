<script lang="ts">
	import { duetTasksExample } from '../../built/components/tasks-duet/duetTasks.examples';
	import HubTasksDuetPage from '../../built/pages/HubTasksDuetPage.svelte';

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

<HubTasksDuetPage tasks={duetTasksExample} {desktopSplit} />
