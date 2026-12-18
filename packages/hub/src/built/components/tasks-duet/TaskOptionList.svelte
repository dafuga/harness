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
	import type { DuetTaskOption } from './duetTasks.types';

	let {
		options,
		onChoose
	}: {
		options: DuetTaskOption[];
		onChoose?: (optionId: string) => void;
	} = $props();
</script>

<div class="duet-options" aria-label="Choices">
	{#each options as option (option.id)}
		<button type="button" class="duet-option" onclick={() => onChoose?.(option.id)}>
			<span class="duet-option-head">
				<strong>{option.label}</strong>
				{#if option.recommended}
					<em class="duet-recommended">Recommended</em>
				{/if}
			</span>
			<span class="duet-option-desc">{option.explanation}</span>
		</button>
	{/each}
</div>

<style>
	.duet-options {
		display: grid;
		gap: var(--hx-space-8);
		margin-top: var(--hx-space-10);
	}

	.duet-option {
		display: grid;
		gap: var(--hx-space-2);
		min-height: var(--hx-space-44);
		padding: var(--hx-space-10) var(--hx-space-14);
		border: 0;
		border-radius: var(--hx-radius-sheet);
		background: var(--hx-color-bubble);
		color: var(--hx-color-text);
		text-align: left;
		cursor: pointer;
	}

	.duet-option-head {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		font-size: var(--hx-type-size-sm);
	}

	.duet-recommended {
		font-style: var(--hx-style-font-normal);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-primary-ink);
	}

	.duet-option-desc {
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-style-leading-snug);
		color: var(--hx-color-text-supporting);
	}
</style>
