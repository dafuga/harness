<script module lang="ts">
	import { duetTasksExample } from './duetTasks.examples';
	export const example = {
		task: duetTasksExample[0],
		positionLabel: '1 of 2'
	};
</script>

<script lang="ts">
	import { canShowTaskDone, type DuetTaskItem } from './duetTasks.types';
	import DetailPanel from '$shared/projects-sessions/hub-home/DetailPanel.svelte';
	import TaskBottomInput from './TaskBottomInput.svelte';
	import TaskDetailHeader from './TaskDetailHeader.svelte';
	import TaskMessageBubble from './TaskMessageBubble.svelte';
	import TaskOptionList from './TaskOptionList.svelte';
	import TaskStepsCard from './TaskStepsCard.svelte';

	let {
		task,
		sectionLabel = 'Important',
		positionLabel = '',
		panel = false,
		showBack = false,
		canPrev = false,
		canNext = false,
		onBack,
		onPrev,
		onNext,
		onChooseOption,
		onDone,
		onReply,
		onAttach,
		onVoice
	}: {
		task: DuetTaskItem;
		sectionLabel?: string;
		positionLabel?: string;
		panel?: boolean;
		showBack?: boolean;
		canPrev?: boolean;
		canNext?: boolean;
		onBack?: () => void;
		onPrev?: () => void;
		onNext?: () => void;
		onChooseOption?: (task: DuetTaskItem, optionId: string) => void;
		onDone?: (task: DuetTaskItem) => void;
		onReply?: (task: DuetTaskItem, text: string) => void;
		onAttach?: () => void;
		onVoice?: () => void;
	} = $props();

	let hasOpenQuestion = $derived(Boolean(task.options && task.options.length > 0));
	let showDoneButton = $derived(canShowTaskDone(task) && Boolean(onDone));
</script>

{#if panel}
	<DetailPanel
		kind="task"
		className="task-panel"
		title={task.project || 'Task'}
		subtitle={positionLabel}
		{onBack}
		onClose={onBack}
		backLabel="Back to tasks"
	>
		{#snippet actions()}
			<button type="button" aria-label="Previous task" disabled={!canPrev} onclick={onPrev}
				>↑</button
			>
			<button type="button" aria-label="Next task" disabled={!canNext} onclick={onNext}>↓</button>
		{/snippet}
		{@render body()}
		{#snippet footer()}
			{#if onReply}{#key task.id}{@render composer()}{/key}{/if}
		{/snippet}
	</DetailPanel>
{:else}
	<section class="duet-detail" aria-label={task.title}>
		<TaskDetailHeader
			{sectionLabel}
			{positionLabel}
			{showBack}
			{canPrev}
			{canNext}
			{onBack}
			{onPrev}
			{onNext}
		/>

		{@render body()}
		{@render composer()}
	</section>
{/if}
{#snippet body()}
	<div class="duet-detail-body" class:embedded={panel}>
		<h1 class="duet-detail-title">{task.title}</h1>
		{#if task.summary}
			<p class="duet-detail-summary">{task.summary}</p>
		{/if}
		<p class="duet-detail-state">
			<strong class="duet-state-word" data-state={task.state}>{task.stateLabel}</strong>
			{#if task.modelLabel}
				<span class="duet-detail-model"> · {task.modelLabel}</span>
			{/if}
			{#if task.updatedLabel}
				<span> · {task.updatedLabel}</span>
			{/if}
		</p>

		{#if showDoneButton}
			<button type="button" class="duet-detail-done" onclick={() => onDone?.(task)}>
				✓ Done
			</button>
		{/if}

		{#if hasOpenQuestion && task.options}
			<TaskOptionList
				options={task.options}
				onChoose={onChooseOption ? (optionId) => onChooseOption?.(task, optionId) : undefined}
			/>
		{/if}

		{#if task.steps && task.steps.length > 0}
			<TaskStepsCard steps={task.steps} />
		{/if}

		{#if task.messages && task.messages.length > 0}
			<div class="duet-detail-thread">
				{#each task.messages as message (message.id)}
					<TaskMessageBubble {message} />
				{/each}
			</div>
		{/if}
	</div>
{/snippet}
{#snippet composer()}
	<footer class="duet-detail-foot">
		<!-- prettier-ignore -->
		<TaskBottomInput mode="reply" draftKey={JSON.stringify([task.scope,task.project,task.id])} onSubmit={(text) => onReply?.(task, text)} {onAttach} {onVoice} />
	</footer>
{/snippet}

<style>
	.duet-detail {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		min-height: 100dvh;
		box-sizing: border-box;
		min-width: 0;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}

	.duet-detail-body {
		display: grid;
		align-content: start;
		gap: var(--hx-space-16);
		padding: var(--hx-space-24) var(--hx-space-32);
		overflow-y: auto;
	}

	.embedded {
		padding: 0;
		overflow: visible;
	}
	.duet-detail-title {
		margin: 0;
		font-size: var(--hx-type-size-3xl);
		line-height: var(--hx-style-leading-tight);
		font-weight: var(--hx-style-weight-bold);
	}

	.duet-detail-summary {
		margin: 0;
		font-size: var(--hx-type-size-base);
		line-height: var(--hx-style-leading-copy);
		color: var(--hx-color-text-muted);
	}

	.duet-detail-state {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}

	.duet-state-word[data-state='working'] {
		color: var(--hx-color-info);
	}

	.duet-state-word[data-state='needs-input'] {
		color: var(--hx-color-warning);
	}

	.duet-state-word[data-state='ready'],
	.duet-state-word[data-state='done'] {
		color: var(--hx-color-success);
	}

	.duet-detail-done {
		justify-self: start;
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-18);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-bubble);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}

	.duet-detail-thread {
		display: grid;
		gap: var(--hx-space-10);
	}

	.duet-detail-foot {
		padding: var(--hx-space-12) var(--hx-space-16) var(--hx-space-16);
	}
</style>
