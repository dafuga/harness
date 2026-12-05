<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				label: 'RAM',
				value: '{free} GB free of {total} GB',
				labelWidth: 32,
				valueWidth: 176
			}
		]
	};
</script>

<script lang="ts">
	let {
		rows
	}: {
		rows: { label: string; value: string; labelWidth: number; valueWidth: number }[];
	} = $props();
</script>

<hx-div class="lvp-list" data-harness-component="label-and-value-pair">
	{#each rows as row, index (index)}
		<hx-div class="lvp-row">
			<hx-span class="lvp-label" style:width="{row.labelWidth}px">{row.label}</hx-span>
			<hx-span class="lvp-value" style:width="{row.valueWidth}px">{row.value}</hx-span>
		</hx-div>
	{/each}
</hx-div>

<style>
	.lvp-list {
		display: block;
		margin: 0;
		padding: 0;
	}

	.lvp-row {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		box-sizing: border-box;
		/* The design row is 42px tall with its 14px text 15px from the top. */
		min-height: 42px;
		margin: 0;
		padding: 15px 1px 13px;
	}

	.lvp-label,
	.lvp-value {
		flex-shrink: 0;
		box-sizing: border-box;
		height: 14px;
		margin: 0;
		padding: 0;
		font-size: 14px;
		line-height: 14px;
		white-space: nowrap;
		overflow: visible;
	}

	.lvp-label {
		color: var(--hx-color-text-muted);
		font-weight: 700;
		text-align: left;
	}

	.lvp-value {
		color: var(--hx-color-text-dialog);
		font-weight: 400;
		text-align: right;
	}
</style>
