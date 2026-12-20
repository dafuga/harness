<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_z6rmao5242 -->
<script lang="ts">
	import { workspaceHost } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
	const host = workspaceHost();
	import { hubHomeSource } from './hubHomeSource.svelte';
	import { homeDownloadConfig } from '../../configs/public-site/homeDownloadConfig';
	import Pill from '$shared/explorer-ui/explorer-kit/Pill.svelte';
	import TaskBottomInput, {
		provideTaskDrafts
	} from '../../built/components/tasks-duet/TaskBottomInput.svelte';
	import PageHeader from '../shared-primitives/PageHeader.svelte';
	import ScopeSwitch from '../shared-primitives/ScopeSwitch.svelte';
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
		onAddTask,
		addWork,
		onScopeChange,
		onUndoDone,
		layout = 'board'
	}: HubTasksDuetPageProps & {
		layout?: 'board' | 'list';
		busy?: ReadonlySet<string>;
		addWork?: (text: string, project: string) => Promise<boolean>;
		onResume?: (task: DuetTaskItem) => void;
	} = $props();
	provideTaskDrafts();
	const source = hubHomeSource();
	let composing = $state(false);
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
	const offerConnection = $derived(
		source?.home?.granted &&
			source.live?.linked === 0 &&
			!source.live.unlisted &&
			active !== 'personal' &&
			!tasks.length &&
			!query.trim()
	);
	const scoped = $derived(
		resolveTaskDetail({ tasks, scope: active, selectedId: null, desktopSplit: false }).visibleTasks
	);
	const view = $derived(filterTaskBoard(scoped, project, query));
	const work = $derived(active === 'work' && addWork && !onAddTask);
	const canCreate = $derived(Boolean(onAddTask || (work && view.selected)));
	function submitTask(text: string) {
		if (onAddTask) return onAddTask(text);
		if (!work || !view.selected || !addWork) return false;
		return addWork(text, view.selected);
	}
	const detail = $derived(
		resolveTaskDetail({ tasks: view.rows, scope: 'all', selectedId, desktopSplit: false })
	);
	function step(delta: number) {
		selectedId = view.rows[detail.selectedIndex + delta]?.id ?? null;
	}
</script>

<hx-div class="opus-tasks" data-part="TasksPage" data-harness-component="tasks-page">
	<hx-main class="page fit">
		<PageHeader title="Tasks" summary={view.summary} bind:search={query} placeholder="Find a task">
			{#if splitWorkPersonal}<ScopeSwitch
					scope={active}
					onChange={(s) => {
						composing = false;
						chosen = s;
						onScopeChange?.(s);
						project = null;
						selectedId = null;
					}}
				/>{/if}
		</PageHeader>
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
			{#if canCreate || offerConnection}
				<hx-div class="tasks-actions">
					{#if canCreate}
						<hx-button
							type="button"
							class="btn sm pri"
							aria-expanded={composing}
							onclick={() => (composing = !composing)}
							>{composing ? 'Cancel' : 'New task'}</hx-button
						>
					{/if}
					{#if offerConnection}
						<hx-a class="btn sm pri" href={homeDownloadConfig.mac.path} data-sveltekit-reload
							>Connect a computer</hx-a
						>
					{/if}
				</hx-div>
			{/if}
		</hx-div>
		{#if canCreate && composing}
			<TaskBottomInput
				mode="add"
				draftKey={JSON.stringify([active, view.selected])}
				onSubmit={submitTask}
			/>
		{/if}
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
</style>
