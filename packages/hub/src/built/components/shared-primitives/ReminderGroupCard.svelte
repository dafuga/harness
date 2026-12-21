<!-- @harness-uid u_l3k744lfwo -->
<script module lang="ts">
	export const example = {
		heading: 'Work',
		count: '7 · 2 due now',
		rows: [
			{ title: 'Run the weekly approvals', dueLabel: 'Due now', sourceLabel: 'Atlas · Weekly' },
			{
				title: 'Check the Birch payment balance',
				dueLabel: 'Due now',
				sourceLabel: 'Birch · Daily'
			},
			{ title: 'Renew the Cedar test build', dueLabel: 'Today 18:00', sourceLabel: 'Cedar' },
			{ title: 'Review the Delta store listing', dueLabel: 'Tomorrow 09:00', sourceLabel: 'Delta' },
			{ title: 'Send the Atlas invoice', dueLabel: 'Wed 2 Dec', sourceLabel: 'Atlas · Monthly' },
			{
				title: 'Rotate the Birch signing key',
				dueLabel: 'Fri 4 Dec',
				sourceLabel: 'Birch · Due Mon 7 Dec'
			},
			{ title: 'Plan the Cedar January release', dueLabel: 'Mon 7 Dec', sourceLabel: 'Cedar' }
		]
	};
</script>

<script lang="ts">
	// @harness-tier organism
	import type { Snippet } from 'svelte';
	import CardFrame from './CardFrame.svelte';

	let {
		heading,
		count,
		rows,
		children
	}: {
		heading: string;
		count: string;
		rows: {
			title: string;
			dueLabel: string;
			sourceLabel: string;
		}[];
		children?: Snippet;
	} = $props();
</script>

{#if children}
	<div class="reminder-group-card-frame">
		{@render children()}
	</div>
{:else}
	<div class="reminder-group-card">
		<CardFrame {heading} {count} {rows} />
	</div>
{/if}

<style>
	.reminder-group-card-frame {
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-panel);
		overflow: hidden;
		color: var(--hx-color-text);
	}
</style>
