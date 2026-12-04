<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		time: '09:00',
		title: 'Nudge production call test',
		subtitle: 'Grok Bot · the box',
		frequency: 'One-off'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import FrequencyTag from './FrequencyTag.svelte';
	import PausedStatusBadge from './PausedStatusBadge.svelte';

	let {
		time,
		title,
		subtitle,
		paused = false,
		frequency,
		pausedText,
		showFrequencyIcon = true,
		onselect
	}: {
		time: string;
		title: string;
		subtitle: string;
		paused?: boolean;
		frequency?: string;
		pausedText?: string;
		showFrequencyIcon?: boolean;
		onselect?: () => void;
	} = $props();
</script>

<hx-div data-harness-component="scheduled-task-card" class="scheduled-task-card">
	<CardFrame flush>
		<hx-button
			type="button"
			class="scheduled-task-card-row"
			class:is-paused={paused}
			aria-label={title}
			onclick={onselect}
		>
			<hx-span class="scheduled-task-card-time">{time}</hx-span>
			<hx-span class="scheduled-task-card-body">
				<hx-span class="scheduled-task-card-title">{title}</hx-span>
				<hx-span class="scheduled-task-card-subtitle">{subtitle}</hx-span>
			</hx-span>
			<hx-span class="scheduled-task-card-status">
				{#if paused && pausedText !== undefined}
					<PausedStatusBadge text={pausedText} />
				{:else if frequency !== undefined}
					<FrequencyTag label={frequency} showIcon={showFrequencyIcon} />
				{/if}
			</hx-span>
		</hx-button>
	</CardFrame>
</hx-div>

<style>
	.scheduled-task-card {
		box-sizing: border-box;
		display: block;
		height: 100%;
		min-width: 0;
	}

	/* CardFrame paints the page surface; this card's box is the row button below. */
	.scheduled-task-card :global(.card-frame) {
		border: 0;
		background: transparent;
	}

	.scheduled-task-card-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--hx-space-16);
		width: 100%;
		min-width: 0;
		min-height: 59px;
		margin: 0;
		padding: var(--hx-space-12) var(--hx-space-14);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius);
		background: var(--hx-color-surface-card);
		box-shadow: none;
		appearance: none;
		color: var(--hx-color-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.scheduled-task-card-time {
		display: block;
		flex: none;
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 600;
		line-height: 17px;
		white-space: nowrap;
	}

	.scheduled-task-card-body {
		display: block;
		flex: 1 1 auto;
		min-width: 0;
	}

	.scheduled-task-card-title {
		display: block;
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 600;
		line-height: 17px;
		white-space: nowrap;
	}

	.scheduled-task-card-subtitle {
		display: block;
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	.scheduled-task-card-status {
		display: block;
		flex: none;
	}

	/* Paused rows use the shared neutral chip role: chip-grey surface with the paused ink. */
	.scheduled-task-card-row.is-paused {
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-paused);
	}

	.scheduled-task-card-row.is-paused .scheduled-task-card-time,
	.scheduled-task-card-row.is-paused .scheduled-task-card-title,
	.scheduled-task-card-row.is-paused .scheduled-task-card-subtitle {
		color: var(--hx-color-text-paused);
	}
</style>
