<script module lang="ts">
	import { duetTasksExample } from '../components/tasks-duet/duetTasks.examples';
	export const example = {
		tasks: duetTasksExample,
		scope: 'all' as const,
		splitWorkPersonal: true,
		desktopSplit: true
	};
</script>

<script lang="ts">
	import {
		DUET_TASK_SECTIONS,
		type DuetTaskItem,
		type DuetTaskScope,
		type DuetTaskSectionId
	} from '../components/tasks-duet/duetTasks.types';
	import TaskBottomInput from '../components/tasks-duet/TaskBottomInput.svelte';
	import TaskDetailPane from '../components/tasks-duet/TaskDetailPane.svelte';
	import TaskListSection from '../components/tasks-duet/TaskListSection.svelte';
	import TaskRow from '../components/tasks-duet/TaskRow.svelte';
	import TaskScopeBar from '../components/tasks-duet/TaskScopeBar.svelte';
	import TaskUndoToast from '../components/tasks-duet/TaskUndoToast.svelte';
	import type { HubTasksDuetPageProps } from './HubTasksDuetPage.types';

	let {
		tasks,
		scope = 'all',
		splitWorkPersonal = true,
		desktopSplit = true,
		selectedId = null,
		undoBanner = null,
		onScopeChange,
		onSelectTask,
		onAddTask,
		onChooseOption,
		onDone,
		onUndoDone,
		onReply
	}: HubTasksDuetPageProps = $props();

	let scopeOverride = $state<DuetTaskScope | null>(null);
	let idOverride = $state<string | null | undefined>(undefined);
	let expanded = $state<Record<DuetTaskSectionId, boolean>>({
		important: true,
		scheduled: false,
		resolved: false,
		archived: false
	});
	let activeScope = $derived(scopeOverride ?? scope);
	let activeId = $derived(idOverride === undefined ? selectedId : idOverride);
	let visibleTasks = $derived(
		!splitWorkPersonal || activeScope === 'all'
			? tasks
			: tasks.filter((task) => task.scope === activeScope)
	);
	let selectedTask = $derived(
		(activeId ? visibleTasks.find((t) => t.id === activeId) : null) ??
			(desktopSplit ? (visibleTasks[0] ?? null) : null)
	);
	let selectedIndex = $derived(
		selectedTask ? visibleTasks.findIndex((t) => t.id === selectedTask.id) : -1
	);

	function chooseScope(next: DuetTaskScope) {
		scopeOverride = next;
		onScopeChange?.(next);
	}

	function selectTask(task: DuetTaskItem | null) {
		idOverride = task?.id ?? null;
		onSelectTask?.(task);
	}

	function stepSelection(delta: number) {
		const next = visibleTasks[selectedIndex + delta];
		if (next) selectTask(next);
	}
</script>

<div class="duet-tasks-shell" class:desktop-split={desktopSplit}>
	{#if desktopSplit || !selectedTask}
		<section class="duet-list-col" aria-label="Tasks list">
			<header class="duet-list-head">
				<h2 class="duet-list-heading">All tasks</h2>
				{#if splitWorkPersonal}
					<TaskScopeBar scope={activeScope} onChange={chooseScope} />
				{/if}
			</header>

			<div class="duet-list-body">
				{#if visibleTasks.length === 0}
					<div class="duet-empty" role="status">
						<strong>All clear</strong>
						<span>No open tasks in this view right now.</span>
					</div>
				{:else}
					{#each DUET_TASK_SECTIONS as sec (sec.id)}
						{@const secTasks = visibleTasks.filter((t) => t.section === sec.id)}
						{#if secTasks.length > 0 || sec.id === 'important'}
							<TaskListSection
								title={sec.title}
								count={secTasks.length}
								expanded={expanded[sec.id]}
								onToggle={() => (expanded[sec.id] = !expanded[sec.id])}
							>
								{#each secTasks as task (task.id)}
									<TaskRow
										{task}
										selected={desktopSplit && selectedTask?.id === task.id}
										hideInlineDecision={desktopSplit && selectedTask?.id === task.id}
										onSelect={selectTask}
										{onChooseOption}
										{onDone}
									/>
								{/each}
							</TaskListSection>
						{/if}
					{/each}
				{/if}
			</div>

			<footer class="duet-list-foot">
				{#if undoBanner}
					<TaskUndoToast taskId={undoBanner.taskId} title={undoBanner.title} onUndo={onUndoDone} />
				{/if}
				<TaskBottomInput mode="add" onSubmit={onAddTask} />
			</footer>
		</section>
	{/if}

	{#if selectedTask}
		<TaskDetailPane
			task={selectedTask}
			sectionLabel={DUET_TASK_SECTIONS.find((s) => s.id === selectedTask.section)?.title ??
				'Important'}
			positionLabel={selectedIndex >= 0 ? `${selectedIndex + 1} of ${visibleTasks.length}` : ''}
			showBack={!desktopSplit}
			canPrev={selectedIndex > 0}
			canNext={selectedIndex >= 0 && selectedIndex < visibleTasks.length - 1}
			onBack={() => selectTask(null)}
			onPrev={() => stepSelection(-1)}
			onNext={() => stepSelection(1)}
			{onChooseOption}
			{onDone}
			{onReply}
		/>
	{/if}
</div>

<style>
	.duet-tasks-shell {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-height: 100dvh;
		box-sizing: border-box;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}

	.duet-tasks-shell.desktop-split {
		grid-template-columns: minmax(22rem, 28rem) minmax(0, 1fr);
	}

	.duet-list-col {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		min-width: 0;
		min-height: 0;
		border-right: var(--hx-border-thin) solid var(--hx-color-border);
	}

	.duet-list-head {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-24) var(--hx-space-20) var(--hx-space-12);
	}

	.duet-list-heading {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
		font-weight: var(--hx-style-weight-bold);
	}

	.duet-list-body {
		display: grid;
		align-content: start;
		gap: var(--hx-space-10);
		padding: var(--hx-space-8) var(--hx-space-20);
		overflow-y: auto;
	}

	.duet-empty {
		display: grid;
		justify-items: center;
		gap: var(--hx-space-6);
		padding: var(--hx-space-48) var(--hx-space-16);
		text-align: center;
		color: var(--hx-color-text-muted);
	}

	.duet-empty strong {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-lg);
	}

	.duet-list-foot {
		display: grid;
		gap: var(--hx-space-10);
		padding: var(--hx-space-12) var(--hx-space-16) var(--hx-space-16);
	}

	@media (max-width: 899px) {
		.duet-tasks-shell {
			min-height: 0;
			height: 100%;
		}
	}
</style>
