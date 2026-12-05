<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2fi4ppwqzg -->
<script module lang="ts">
	export const example = {
		deviceLabel: 'This device',
		deviceName: 'harbor-mbp-2 (MacBook Pro, macOS)'
	};
</script>

<script lang="ts">
	import DeviceLabelAndValuePair from '../shared-primitives/DeviceLabelAndValuePair.svelte';

	let { deviceLabel, deviceName }: { deviceLabel: string; deviceName: string } = $props();
</script>

<hx-section class="requesting-device" data-harness-component="new-device-code-requesting-device">
	<DeviceLabelAndValuePair label={deviceLabel} value={deviceName} />
</hx-section>

<style>
	.requesting-device {
		box-sizing: border-box;
		display: block;
		width: 100%;
		max-width: 638px;
		margin: 0;
		padding: 0;
	}

	@media (max-width: 600px) {
		.requesting-device :global(.device-row) {
			flex-direction: column;
			align-items: flex-start;
			justify-content: flex-start;
			gap: var(--hx-space-8);
			height: auto;
			padding: var(--hx-space-16);
			border: 1px solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-large);
		}
	}
</style>
