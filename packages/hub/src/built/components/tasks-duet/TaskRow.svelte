<script module lang="ts">
	export const example = {
		task: {
			id: 'demo-task-1',
			title: 'Prepare release checklist',
			summary: 'Review staging checks before shipping.',
			scope: 'work' as const,
			section: 'important' as const,
			state: 'ready' as const,
			stateLabel: 'Ready for you',
			nextStep: 'Tap Done when reviewed',
			timeLabel: '4m',
			updatedLabel: 'Updated 4m ago'
		},
		selected: false,
		hideInlineDecision: false
	};
</script>

<script lang="ts">
	import { canShowTaskDone, type DuetTaskItem } from './duetTasks.types';
	import TaskOptionList from './TaskOptionList.svelte';
	import TaskStatusIcon from './TaskStatusIcon.svelte';

	let {
		task,
		selected = false,
		hideInlineDecision = false,
		onSelect,
		onChooseOption,
		onDone
	}: {
		task: DuetTaskItem;
		selected?: boolean;
		hideInlineDecision?: boolean;
		onSelect?: (task: DuetTaskItem) => void;
		onChooseOption?: (task: DuetTaskItem, optionId: string) => void;
		onDone?: (task: DuetTaskItem) => void;
	} = $props();

	let hasOpenQuestion = $derived(Boolean(task.options && task.options.length > 0));
	let showInlineOptions = $derived(hasOpenQuestion && !hideInlineDecision);
	let showDoneButton = $derived(canShowTaskDone(task) && Boolean(onDone));
</script>

<article class="duet-row" class:selected aria-current={selected ? 'true' : undefined}>
	<div class="duet-row-icon">
		<TaskStatusIcon state={task.state} label={task.stateLabel} />
	</div>
	<div class="duet-row-body">
		<button type="button" class="duet-row-main" onclick={() => onSelect?.(task)}>
			<span class="duet-row-line1">
				<strong class="duet-row-title">{task.title}</strong>
				<time class="duet-row-time">{task.timeLabel}</time>
			</span>
			<span class="duet-row-line2">
				<span class="duet-row-state" data-state={task.state}>{task.stateLabel}</span>
				{#if task.modelLabel}
					<span class="duet-row-model"> · {task.modelLabel}</span>
				{/if}
				{#if task.nextStep}
					<span> · {task.nextStep}</span>
				{/if}
			</span>
		</button>

		{#if showInlineOptions && task.options}
			<TaskOptionList
				options={task.options}
				onChoose={(optionId) => onChooseOption?.(task, optionId)}
			/>
		{/if}

		{#if showDoneButton}
			<button type="button" class="duet-done-btn" onclick={() => onDone?.(task)}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M5 13l4 4L19 7" />
				</svg>
				<span>Done</span>
			</button>
		{/if}
	</div>
</article>

<style>
	.duet-row {
		display: grid;
		grid-template-columns: var(--hx-space-24) minmax(0, 1fr);
		column-gap: var(--hx-space-14);
		padding: var(--hx-space-10) var(--hx-space-12);
		border-radius: var(--hx-radius-sheet);
	}

	.duet-row.selected {
		background: var(--hx-color-selected);
	}

	.duet-row-icon {
		padding-top: var(--hx-space-1);
	}

	.duet-row-body {
		min-width: 0;
	}

	.duet-row-main {
		display: grid;
		gap: var(--hx-space-2);
		width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}

	.duet-row-line1 {
		display: flex;
		align-items: baseline;
		gap: var(--hx-space-12);
		min-width: 0;
	}

	.duet-row-title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text);
	}

	.duet-row-time {
		flex: none;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
	}

	.duet-row-line2 {
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.duet-row-state[data-state='working'] {
		color: var(--hx-color-info);
	}

	.duet-row-state[data-state='needs-input'] {
		color: var(--hx-color-warning);
	}

	.duet-row-state[data-state='ready'],
	.duet-row-state[data-state='done'] {
		color: var(--hx-color-success);
	}

	.duet-row-model {
		color: var(--hx-color-text-supporting);
		font-weight: var(--hx-style-weight-medium);
	}

	.duet-done-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-18) 0 var(--hx-space-14);
		margin-top: var(--hx-space-10);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-bubble);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}

	.duet-done-btn svg {
		width: var(--hx-space-18);
		height: var(--hx-space-18);
		color: var(--hx-color-success);
		fill: none;
		stroke: currentColor;
		stroke-width: var(--hx-border-thick);
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
