<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2zmx6nstkz -->
<script module lang="ts">
	export const example = { label: 'Spec: customers can check out', status: 'spec' };
</script>

<script lang="ts">
	import StatusChip from './StatusChip.svelte';

	let { label, status }: { label: string; status: string } = $props();
</script>

<hx-div class="loop-step-row" data-harness-component="loop-step-row">
	<hx-span class="loop-step-label">{label}</hx-span>
	<StatusChip text={status} />
</hx-div>

<style>
	.loop-step-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		box-sizing: border-box;
		width: 540px;
		max-width: 100%;
		padding: 14px 18px 14px 18px;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.loop-step-label {
		display: block;
		min-width: 0;
		margin: 0;
		font-size: 14px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 21px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}
</style>
