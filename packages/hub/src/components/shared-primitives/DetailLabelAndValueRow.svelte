<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Broker', value: 'Studio Mac' };
</script>

<script lang="ts">
	let { label, value }: { label: string; value: string } = $props();
</script>

<hx-div class="detail-label-and-value-row" data-harness-component="detail-label-and-value-row">
	<hx-span class="detail-label">{label}</hx-span>
	<hx-span class="detail-value">{value}</hx-span>
</hx-div>

<style>
	.detail-label-and-value-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 469px;
		max-width: 100%;
		height: 44px;
		padding: 12px 16px;
		background: var(--hx-color-surface-card);
		border: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
	}

	.detail-label,
	.detail-value {
		font-size: 14px;
		white-space: nowrap;
	}

	.detail-label {
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}

	.detail-value {
		color: var(--hx-color-text-dialog);
		font-weight: 600;
	}
</style>
