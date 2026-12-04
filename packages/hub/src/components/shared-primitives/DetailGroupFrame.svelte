<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'Broker', value: 'Studio Mac' },
			{ label: 'Source', value: 'Grok Bot' },
			{ label: 'Entries', value: '1' },
			{ label: 'Time left', value: '42s' }
		]
	};
</script>

<script lang="ts">
	let { rows }: { rows: { label: string; value: string }[] } = $props();
</script>

<hx-div class="detail-group-frame" data-harness-component="detail-group-frame">
	{#each rows as row}
		<hx-div class="detail-group-row">
			<hx-span class="detail-group-label">{row.label}</hx-span>
			<hx-span class="detail-group-value">{row.value}</hx-span>
		</hx-div>
	{/each}
</hx-div>

<style>
	.detail-group-frame {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: 471px;
		height: 177px;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		overflow: hidden;
	}

	.detail-group-row {
		box-sizing: border-box;
		display: flex;
		flex: 1 1 0;
		align-items: center;
		justify-content: space-between;
		min-height: 0;
		padding: 0 16px;
	}

	.detail-group-row + .detail-group-row {
		border-top: 1px solid var(--hx-color-surface-card-line);
	}

	.detail-group-label,
	.detail-group-value {
		display: block;
		margin: 0;
		font-size: 14px;
		line-height: 20px;
		white-space: nowrap;
	}

	.detail-group-label {
		font-weight: 400;
		color: var(--hx-color-text-muted);
	}

	.detail-group-value {
		font-weight: 700;
		color: var(--hx-color-text-dialog);
	}
</style>
