<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'This device',
		value: 'harbor-mbp-2 (MacBook Pro, macOS)'
	};
</script>

<script lang="ts">
	let { label, value }: { label: string; value: string } = $props();
</script>

<hx-div class="device-row" data-harness-component="device-label-and-value-pair">
	<hx-span class="device-label">{label}</hx-span>
	<hx-span class="device-value">{value}</hx-span>
</hx-div>

<style>
	.device-row {
		box-sizing: border-box;
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: center;
		gap: var(--hx-space-8);
		width: 100%;
		max-width: 638px;
		height: 35px;
		padding: var(--hx-space-16) 0 0 0;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.device-label,
	.device-value {
		display: inline-block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		min-width: 0;
		line-height: 16px;
		font-size: var(--hx-type-size-compact);
		white-space: nowrap;
	}

	.device-label {
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}

	.device-value {
		color: var(--hx-color-chip-grey-text);
		font-weight: 600;
	}
</style>
