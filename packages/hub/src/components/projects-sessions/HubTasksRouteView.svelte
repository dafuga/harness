<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { page } from '$app/state';
	import HubAppShell from '../../built/components/shell/HubAppShell.svelte';
	import { duetTasksExample } from '../../built/components/tasks-duet/duetTasks.examples';
	import { canShowTaskDone } from '../../built/components/tasks-duet/duetTasks.types';
	import HubTasksDuetPage from '../../built/pages/HubTasksDuetPage.svelte';
	import HubRootPage from './HubRootPage.svelte';

	let desktopSplit = $state(true);
	let doneIds = $state<string[]>([]);
	const demoMode = $derived(page.url.searchParams.get('demo') === '1');

	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia('(min-width: 900px)');
		const update = () => (desktopSplit = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});
</script>

{#if demoMode}
	<HubAppShell activeNav="tasks" title="Tasks">
		<HubTasksDuetPage
			tasks={duetTasksExample.filter((t) => !doneIds.includes(t.id))}
			{desktopSplit}
			onDone={(t) => canShowTaskDone(t) && (doneIds = [...doneIds, t.id])}
		/>
	</HubAppShell>
{:else}
	<HubRootPage defaultPage="tasks" />
{/if}
