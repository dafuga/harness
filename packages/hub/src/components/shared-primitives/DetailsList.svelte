<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_s4g66gfy7o -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'Account', value: 'Personal account' },
			{ label: 'Name it gave itself', value: 'harbor-mbp-2' },
			{ label: 'Platform', value: 'macOS 26.1, MacBook Pro' },
			{ label: 'Requested', value: '23:58 from Lisbon, PT' }
		]
	};
</script>

<script lang="ts">
	import DetailRow from './DetailRow.svelte';

	let { rows }: { rows: { label: string; value: string }[] } = $props();
</script>

<hx-ul
	data-harness-component="details-list"
	class="details-list"
	aria-label="Account and device details"
>
	{#each rows as row, index (index)}
		<hx-li class="details-row" class:details-band={index > 0}>
			<DetailRow label={row.label} value={row.value} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	/* The box: one border and background around every row, sized to the design (550px wide). */
	.details-list {
		box-sizing: border-box;
		width: 550px;
		max-width: 100%;
		margin: 0;
		padding: 4px 16px;
		list-style: none;
		background: var(--hx-color-ask);
		border: 1px solid var(--hx-color-option-line);
		border-radius: 10px;
	}

	.details-row {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 11px 0;
		list-style: none;
	}

	/* Each row after the first sits on a hairline band. */
	.details-band {
		border-top: 1px solid var(--hx-color-option-line);
	}
</style>
