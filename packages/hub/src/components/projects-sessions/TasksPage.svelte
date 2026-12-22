<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_z6rmao5242 -->
<script lang="ts">
	import { workspaceHost } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
	const host = workspaceHost();
	import { hubHomeSource } from './hubHomeSource.svelte';
	import { homeDownloadConfig } from '../../configs/public-site/homeDownloadConfig';
	import Pill from '$shared/explorer-ui/explorer-kit/Pill.svelte';
	import PageHeader from '../../../../reports/src/components/projects-sessions/hub-home/PageHeader.svelte';
	import ScopeSwitch from '$reports/components/projects-sessions/hub-home/ScopeSwitch.svelte';
	import TaskBoard from '../shared-primitives/TaskBoard.svelte';
	import TaskDetailPane from '../../built/components/tasks-duet/TaskDetailPane.svelte';
	import UndoMessage from '$reports/components/projects-sessions/hub-home/UndoMessage.svelte';
	import { filterTaskBoard, resolveTaskDetail } from '../../lib/factories/TasksFactory';
	import type { HubTasksDuetPageProps } from '../../built/pages/HubTasksDuetPage.types';
	import type {
		DuetTaskItem,
		DuetTaskScope
	} from '../../built/components/tasks-duet/duetTasks.types';
	import '../shared-primitives/tasks.css';
	let {
		tasks,
		busy,
		scope = 'all',
		splitWorkPersonal = true,
		undoBanner,
		onChooseOption,
		onDone,
		onResume,
		onReply,
		onScopeChange,
		onUndoDone,
		layout = 'board'
	}: HubTasksDuetPageProps & {
		layout?: 'board' | 'list';
		busy?: ReadonlySet<string>;
		onResume?: (task: DuetTaskItem) => void;
	} = $props();
	const source = hubHomeSource();
	let query = $state('');
	let project = $state<string | null>(null);
	let selectedId = $state<string | null>(null);
	let chosen = $state<DuetTaskScope | null>(null);
	$effect(() => {
		const hit = host?.target();
		if (hit?.kind !== 'task') return;
		query = '';
		project = null;
		chosen = 'all';
		selectedId = hit.id;
	});
	const active = $derived(splitWorkPersonal ? (chosen ?? scope) : scope);
	const uncached = $derived(!!source && !source.snapshot && !tasks.length && active !== 'personal');
	const loading = $derived(uncached && !source?.home);
	const unavailable = $derived(uncached && !!source?.home?.granted && !!source?.live);
	const offerConnection = $derived(
		source?.home?.granted &&
			source.live?.linked === 0 &&
			!source.live.unlisted &&
			active !== 'personal' &&
			!tasks.length &&
			!query.trim()
	);
	const emptyWorkspace = $derived(
		active === 'all' && !tasks.length && !query.trim() && !!source?.snapshot && !offerConnection
	);
	const bareHeader = $derived(loading || unavailable || emptyWorkspace);
	const scoped = $derived(
		resolveTaskDetail({ tasks, scope: active, selectedId: null, desktopSplit: false }).visibleTasks
	);
	const view = $derived(filterTaskBoard(scoped, project, query));
	const detail = $derived(
		resolveTaskDetail({ tasks: view.rows, scope: 'all', selectedId, desktopSplit: false })
	);
	function step(delta: number) {
		selectedId = view.rows[detail.selectedIndex + delta]?.id ?? null;
	}
</script>

<hx-div class="opus-tasks" data-part="TasksPage" data-harness-component="tasks-page">
	<hx-main class="page fit">
		<PageHeader
			title="Tasks"
			summary={loading ? 'Loading…' : unavailable || emptyWorkspace ? '\u00A0' : view.summary}
			bind:search={query}
			placeholder={bareHeader ? undefined : 'Find a task'}
		>
			{#if splitWorkPersonal && !bareHeader}<ScopeSwitch
					iconsOnly
					value={active === 'all' ? 'both' : active}
					onChange={(value) => {
						const s = value === 'both' ? 'all' : value;
						chosen = s;
						onScopeChange?.(s);
						project = null;
						selectedId = null;
					}}
				/>{/if}
		</PageHeader>
		{#if loading}
			<hx-div class="tasks-loading" aria-busy="true">{#each Array(6) as _, i (i)}<hx-div class="task-skeleton" aria-hidden="true"></hx-div>{/each}</hx-div>
		{:else if unavailable}
			<hx-div class="tasks-unavailable">
				<hx-h2>This page could not load</hx-h2>
				<hx-p class="mut" style="margin: var(--hx-space-6) 0 var(--hx-space-14)">The main Mac is not answering. Your tasks are safe.</hx-p>
				<hx-div class="tasks-actions">
					<hx-button type="button" class="btn pri" onclick={() => source?.refresh?.()}>Try again</hx-button>
					{#if offerConnection}<hx-a class="btn sm pri" href={homeDownloadConfig.mac.path} data-sveltekit-reload>Connect a computer</hx-a>{/if}
				</hx-div>
			</hx-div>
		{:else if emptyWorkspace}
			<hx-div class="empty" data-part="EmptyMessage">
				<hx-h2 style="color:var(--ink)">No tasks yet</hx-h2>
				<hx-p>Tell an agent what you need and it adds the task.</hx-p>
			</hx-div>
		{:else}
			<hx-div class="tasks-toolbar">
				<hx-div class="chips" role="group" aria-label="Projects">
					{#each [null, ...view.projects] as name (name)}
						<hx-button
							type="button"
							class="project-filter"
							aria-pressed={view.selected === name}
							onclick={() => {
								project = name;
								selectedId = null;
							}}
							><Pill variant="chip" tone={view.selected === name ? 'on' : ''}>{name ?? 'All'}</Pill
							></hx-button
						>
					{/each}
				</hx-div>
				{#if offerConnection}
					<hx-div class="tasks-actions">
						<hx-a class="btn sm pri" href={homeDownloadConfig.mac.path} data-sveltekit-reload
							>Connect a computer</hx-a
						>
					</hx-div>
				{/if}
			</hx-div>
			<TaskBoard
				columns={view.columns}
				{layout}
				{query}
				{selectedId}
				onOpen={(task) => (selectedId = task.id)}
				{onDone}
				onResume={onResume
					? (task) => {
							if (!busy?.has(task.id)) onResume(task);
						}
					: undefined}
			/>
		{/if}
	</hx-main>
	{#if detail.selectedTask}
		<TaskDetailPane
			task={detail.selectedTask}
			panel={true}
			positionLabel={`${detail.selectedIndex + 1} of ${view.rows.length}`}
			onBack={() => (selectedId = null)}
			onPrev={() => step(-1)}
			onNext={() => step(1)}
			canPrev={detail.selectedIndex > 0}
			canNext={detail.selectedIndex < view.rows.length - 1}
			onChooseOption={busy?.has(detail.selectedTask.id) ? undefined : onChooseOption}
			{onDone}
			{onReply}
		/>
	{/if}
	{#if undoBanner}
		{@const id = undoBanner.taskId}
		<UndoMessage message="Task completed" undo={onUndoDone ? () => onUndoDone?.(id) : undefined} />
	{/if}
</hx-div>

<style>
	.tasks-toolbar {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		flex-wrap: wrap;
	}
	.tasks-toolbar > .chips {
		flex: 1 1 auto;
		min-width: 0;
	}
	.tasks-actions {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		flex: none;
	}
	@container app (max-width: 640px) {
		.tasks-actions .btn {
			min-height: var(--hx-space-44);
		}
	}
	:global(.opus-tasks .tasks-loading) {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
		gap: var(--hx-space-14);
	}
	:global(.opus-tasks .task-skeleton) {
		height: 120px;
		border-radius: var(--hx-radius-sheet);
		background: var(--surface);
	}
	:global(.opus-tasks .tasks-unavailable) {
		padding: var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--line);
		border-radius: var(--hx-radius-xlarge);
		background: var(--surface);
	}
</style>
