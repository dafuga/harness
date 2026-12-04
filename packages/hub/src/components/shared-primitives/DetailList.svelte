<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Detail list',
		rows: [
			{ key: 'Site', value: 'npmjs.com', pill: false },
			{ key: 'Computer', value: 'Studio Mac', pill: false },
			{ key: 'Time left', value: '45s', pill: true }
		]
	};
</script>

<script lang="ts">
	type DetailRow = { key: string; value: string; pill: boolean };

	let { rows, label }: { rows: DetailRow[]; label: string } = $props();
</script>

<hx-div class="detail-list" aria-label={label} data-harness-component="detail-list">
	{#each rows as row (row.key)}
		<hx-div class="row">
			<hx-span class="term">{row.key}</hx-span>
			{#if row.pill}
				<hx-span class="value pill">{row.value}</hx-span>
			{:else}
				<hx-span class="value">{row.value}</hx-span>
			{/if}
		</hx-div>
	{/each}
</hx-div>

<style>
	.detail-list {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0 4px;
	}

	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		box-sizing: border-box;
		width: 100%;
		height: 46px;
		margin: 0;
		padding: 0 0 0 1px;
	}

	.row:not(:last-child) {
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	.row:last-child {
		height: auto;
		padding-top: 14px;
	}

	.term {
		display: inline-block;
		box-sizing: border-box;
		margin: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}

	.value {
		display: inline-block;
		box-sizing: border-box;
		margin: 0 0 0 auto;
		font-size: 14px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	.value.pill {
		display: inline-flex;
		align-items: center;
		height: 25px;
		padding: 3px 12px;
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 999px;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		line-height: 17px;
	}
</style>
