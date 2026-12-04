<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'DeviceLabelAndValuePair' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="device-label-and-value-pair">
	<hx-h2>{label}</hx-h2>
</hx-section>
