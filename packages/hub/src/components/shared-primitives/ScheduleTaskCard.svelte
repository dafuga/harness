<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		time: '23:00',
		title: 'Nightly tracker backup',
		subtitle: 'Tracker keeper · the box',
		frequency: 'Daily',
		status: null,
		href: '#scheduled-task'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import FrequencyChip from './FrequencyChip.svelte';
	import StatusBadge from './StatusBadge.svelte';
	import type { StatusBadgeProps } from './StatusBadge.types';

	let {
		time,
		title,
		subtitle,
		frequency,
		status,
		href
	}: {
		time: string;
		title: string;
		subtitle: string;
		frequency: string;
		status: StatusBadgeProps | null;
		href: string;
	} = $props();
</script>

<CardFrame appearance="row">
	<hx-a class="schedule-task-card" data-harness-component="schedule-task-card" {href}>
		<hx-span class="schedule-task-card-time">{time}</hx-span>
		<hx-span class="schedule-task-card-body">
			<hx-span class="schedule-task-card-title">{title}</hx-span>
			<hx-span class="schedule-task-card-subtitle">{subtitle}</hx-span>
		</hx-span>
		{#if status}
			<StatusBadge text={status.text} tone={status.tone} />
		{:else}
			<FrequencyChip label={frequency} leadingIcon={true} />
		{/if}
	</hx-a>
</CardFrame>

<style>
	.schedule-task-card {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 20px;
		width: 100%;
		min-width: 0;
		/* CardFrame's row padding is 16px; -1px top and bottom gives the design's 15px row. */
		margin: -1px 0;
		padding: 0;
		color: inherit;
		text-decoration: none;
	}

	.schedule-task-card-time {
		flex: none;
		width: 60px;
		color: var(--hx-color-chip-grey-text);
		font-size: 14px;
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-snug);
		white-space: nowrap;
	}

	.schedule-task-card-body {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		/* The title and subtitle keep the design's 2px gap. */
	}

	.schedule-task-card-title {
		color: var(--hx-color-text);
		font-size: 15px;
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-snug);
		white-space: nowrap;
	}

	.schedule-task-card-subtitle {
		color: var(--hx-color-text-muted);
		font-size: 13px;
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-style-leading-snug);
		white-space: nowrap;
	}
</style>
