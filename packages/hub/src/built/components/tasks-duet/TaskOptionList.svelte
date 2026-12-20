<script module lang="ts">
	export const example = {
		options: [
			{
				id: 'opt-1',
				label: 'Ship mobile and desktop',
				explanation: 'Apply the Duet layout across iPhone, Mac app, and web.',
				recommended: true
			}
		]
	};
</script>

<script lang="ts">
	import ChoiceList from '$reports/components/projects-sessions/hub-home/ChoiceList.svelte';
	import { orderedChoices } from '$reports/components/projects-sessions/hub-home/hubHomeChoices';
	import type { DuetTaskOption } from './duetTasks.types';

	let {
		options,
		onChoose,
		busy = false
	}: {
		options: DuetTaskOption[];
		onChoose?: (optionId: string) => void;
		busy?: boolean;
	} = $props();

	const choices = $derived(
		orderedChoices({
			options: options.map(({ label, explanation, recommended }) => ({
				label,
				effect: explanation,
				recommended: recommended ? (true as const) : undefined
			}))
		})
	);
</script>

<div class="duet-options">
	{#if options.length === 1 && options[0].id === 'reopen'}
		<button
			type="button"
			class="hh-choice"
			disabled={busy || !onChoose}
			onclick={() => onChoose?.('reopen')}
		>
			{options[0].label}
			<span class="hh-choice-effect">{options[0].explanation}</span>
		</button>
	{:else}
		<ChoiceList
			{choices}
			busy={busy || !onChoose}
			onpick={(number) => onChoose?.(options[number - 1].id)}
		/>
	{/if}
</div>

<style>
	.duet-options {
		margin-top: var(--hx-space-10);
	}
	.duet-options :global(.hh-choices) {
		display: grid;
		gap: var(--hx-space-8);
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	@media (max-width: 560px) {
		.duet-options :global(.hh-choices) {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.duet-options :global(.hh-choice) {
		display: grid;
		align-content: start;
		justify-items: start;
		gap: var(--hx-space-4);
		min-width: 0;
		overflow-wrap: anywhere;
		min-height: var(--hx-space-44);
		padding: var(--hx-space-8) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		text-align: left;
		font: inherit;
	}
	.duet-options :global(.hh-choice[data-recommended]) {
		border-color: var(--hx-color-primary-line);
	}
	.duet-options :global(button.hh-choice:enabled) {
		cursor: pointer;
	}
	.duet-options :global(button.hh-choice:active:enabled) {
		background: var(--hx-color-selected);
	}
	.duet-options :global(.hh-choice:disabled) {
		opacity: var(--hx-opacity-disabled);
	}
	.duet-options :global(.hh-choice-badge) {
		order: -1;
		padding-inline: var(--hx-space-4);
		border-radius: var(--hx-radius-compact);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.duet-options :global(.hh-choice-effect) {
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
