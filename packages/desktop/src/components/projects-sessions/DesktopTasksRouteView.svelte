<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from '$shared/explorer-ui/explorer-kit/EmptyState.svelte';
	import { page } from '$app/state';
	import { homeBoard } from '$reports/components/projects-sessions/hub-home/hubHomeMerge';
	import { listedHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
	import { homeProviderReadingIsStale } from '$reports/lib/projects-sessions/hub-home/homeProviderPayload';
	import { duetTasksExample } from '$hub/built/components/tasks-duet/duetTasks.examples';
	import {
		canShowTaskDone,
		type DuetTaskItem
	} from '$hub/built/components/tasks-duet/duetTasks.types';
	import HubBuiltTasksDuet from '$hub/components/projects-sessions/HubBuiltTasksDuet.svelte';
	import TasksPage from '$hub/components/projects-sessions/TasksPage.svelte';
	import { personalTaskSession } from '$hub/lib/factories/TasksFactory';
	import { sharedNativeHome } from '../../lib/stores/projects-sessions/nativeHome.svelte';

	const source = sharedNativeHome();
	const demoMode = $derived(page.url.searchParams.get('demo') === '1');
	let doneIds = $state<string[]>([]);
	let undoBanner = $state<{ taskId: string; title: string } | null>(null);
	let demoTasks = $derived(duetTasksExample.filter((item) => !doneIds.includes(item.id)));

	const liveData = $derived.by(() => {
		const home = source?.home;
		const now = source?.now ?? Date.now();
		if (!home) {
			return {
				openAsks: [],
				pastDue: [],
				schedule: null,
				agents: null,
				plans: null,
				liveOverview: null,
				now
			};
		}
		const { agents, openAsks } = listedHomeSnapshot(home);
		const routines =
			Array.isArray(home.providers.routines) &&
			!homeProviderReadingIsStale(home.providers.routinesReadAt, now);
		const { upcoming, pastDue } = homeBoard(home, routines, now);
		return {
			openAsks,
			pastDue,
			schedule: upcoming,
			agents,
			plans: home.plans,
			liveOverview: home.liveOverview ?? null,
			now
		};
	});

	function handleDemoDone(task: DuetTaskItem) {
		if (!canShowTaskDone(task)) return;
		doneIds = [...doneIds, task.id];
		undoBanner = { taskId: task.id, title: task.title };
	}

	function handleDemoUndo(taskId: string) {
		doneIds = doneIds.filter((id) => id !== taskId);
		undoBanner = null;
	}
</script>

<svelte:head><title>Tasks · Harness</title></svelte:head>
{#if demoMode}
	<TasksPage
		tasks={demoTasks}
		{undoBanner}
		onDone={handleDemoDone}
		onUndoDone={handleDemoUndo}
	/>
{:else if !source?.home}
	<hx-main class="tasks-source">
		<EmptyMessage role="status" className="tasks-message" component="EmptyMessage">
			{source && !source.settled ? 'Loading tasks…' : 'Tasks unavailable'}
		</EmptyMessage>
	</hx-main>
{:else}
	<HubBuiltTasksDuet
		personalTasks={source.personalTasks}
		openPersonalTasks={personalTaskSession}
		openAsks={liveData.openAsks}
		pastDue={liveData.pastDue}
		schedule={liveData.schedule}
		agents={liveData.agents}
		plans={liveData.plans}
		liveOverview={liveData.liveOverview}
		scope="both"
		now={liveData.now}
		send={source.send}
		receipt={source.receipt}
	/>
{/if}

<style>
	.tasks-source :global(.tasks-message) {
		margin: var(--hx-space-16);
		padding: var(--hx-space-26) var(--hx-space-16);
		text-align: center;
		color: var(--ink3, var(--hx-color-text-muted));
		font-size: var(--hx-type-size-sm);
		border: var(--hx-border-thin) dashed var(--line, var(--hx-color-border));
		border-radius: var(--hx-radius-sheet);
	}
</style>
