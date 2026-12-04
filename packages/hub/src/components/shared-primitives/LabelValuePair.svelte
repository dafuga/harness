<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Site', value: 'npmjs.com' };
</script>

<script lang="ts">
	let { label, value }: { label: string; value: string } = $props();
</script>

<hx-div data-harness-component="label-value-pair" class="label-value-row">
	<hx-span class="label-value-label">{label}</hx-span>
	<hx-span class="label-value-value">{value}</hx-span>
</hx-div>

<style>
	.label-value-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 541px;
		max-width: 100%;
		margin: 0;
		padding: 14px 0;
		border-radius: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
	}
	.label-value-label,
	.label-value-value {
		margin: 0;
		padding: 0;
		font-size: 14px;
		line-height: 17px;
		white-space: nowrap;
	}
	.label-value-label {
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}
	.label-value-value {
		color: var(--hx-color-text-dialog);
		font-weight: 700;
	}
</style>
