<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_rtfs3skx4o -->
<script module lang="ts">
	export const example = {
		entries: [
			{ time: '14:05', text: 'You asked for this task in chat' },
			{ time: '14:07', text: 'The session started 4 subsessions' },
			{ time: '14:39', text: 'Check the importer on staging asked a question' }
		]
	};
</script>

<script lang="ts">
	import LabelValuePair from './LabelValuePair.svelte';

	let { entries }: { entries: { time: string; text: string }[] } = $props();
</script>

<hx-ul data-harness-component="history-entry-row" class="history-rows">
	{#each entries as entry, index (index)}
		<hx-li class="history-row">
			<LabelValuePair label={entry.time} value={entry.text} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	.history-rows {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.history-row {
		display: block;
		height: 16px;
		margin: 0;
		padding: 0;
	}

	/* The design draws each entry on one line: timestamp left, event right. */
	.history-row :global([data-harness-component='label-value-pair']) {
		display: flex;
		align-items: center;
		width: 100%;
		height: 16px;
		margin: 0;
		padding: 0;
	}

	.history-row :global(.lvp-label),
	.history-row :global(.lvp-value) {
		display: block;
		flex: 0 0 auto;
		height: 16px;
		margin: 0;
		padding: 0;
		line-height: 16px;
		color: var(--hx-color-text-dialog);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		white-space: nowrap;
	}

	.history-row :global(.lvp-label) {
		width: 40px;
	}

	.history-row :global(.lvp-value) {
		flex: 1 1 auto;
		min-width: 0;
	}
</style>
