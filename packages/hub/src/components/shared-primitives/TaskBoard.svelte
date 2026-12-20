<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_clzjkpcche -->
<script lang="ts">
	import TaskCard from './TaskCard.svelte';
	import type { DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';
	import type { filterTaskBoard } from '../../lib/factories/TasksFactory';
	let {
		columns,
		layout = 'board',
		query = '',
		selectedId,
		onOpen,
		onDone,
		onResume
	}: {
		columns: ReturnType<typeof filterTaskBoard>['columns'];
		layout?: 'board' | 'list';
		query?: string;
		selectedId?: string | null;
		onOpen: (task: DuetTaskItem) => void;
		onDone?: (task: DuetTaskItem) => void;
		onResume?: (task: DuetTaskItem) => void;
	} = $props();
	let active = $state('needs');
	const current = $derived(columns.some((c) => c.id === active) ? active : (columns[0]?.id ?? ''));
</script>

{#if layout === 'board'}
	<hx-div class="chips only-p" role="group" aria-label="Task columns">
		{#each columns as col (col.id)}
			<hx-button
				type="button"
				class={current === col.id ? 'chip on' : 'chip'}
				aria-pressed={current === col.id}
				onclick={() => (active = col.id)}
				><hx-i class={'dot ' + col.tone} aria-hidden="true"></hx-i>{col.label}
				<hx-span class="col-count">{col.tasks.length}</hx-span></hx-button
			>
		{/each}
	</hx-div>
{/if}
<hx-div
	class={layout === 'board' ? 'board' : 'tlist'}
	data-part="TaskBoard"
	data-harness-component="task-board"
>
	{#each columns as col (col.id)}
		{#if layout === 'board' || col.tasks.length}
			<hx-section class={current === col.id ? 'col cur' : 'col'} aria-label={col.label}>
				<hx-header
					><hx-i class={'dot ' + col.tone}></hx-i>{col.label}<hx-span class="n"
						>{col.tasks.length}</hx-span
					></hx-header
				>
				<hx-ul>
					{#each col.tasks as task (task.id)}
						<hx-li
							><TaskCard
								{task}
								layout={layout === 'board' ? 'card' : 'row'}
								selected={task.id === selectedId}
								{onOpen}
								{onDone}
								{onResume}
							/></hx-li
						>
					{:else}
						<hx-li
							><hx-div class="empty"
								>{query.trim()
									? 'No match.'
									: col.id === 'needs'
										? 'Nothing needs you.'
										: 'Empty.'}</hx-div
							></hx-li
						>
					{/each}
				</hx-ul>
			</hx-section>
		{/if}
	{/each}
	{#if layout === 'list' && !columns.some((c) => c.tasks.length)}<hx-div class="empty"
			>No match.</hx-div
		>{/if}
</hx-div>

<style>
	.chips.only-p {
		touch-action: pan-x;
	}
	.chips.only-p .chip {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
	}
	.col-count {
		font-variant-numeric: tabular-nums;
	}
</style>
