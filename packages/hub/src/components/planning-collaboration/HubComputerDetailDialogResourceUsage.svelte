<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubComputerDetailDialogResourceUsage' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-computer-detail-dialog-resource-usage">
	<hx-h2>{label}</hx-h2>
</hx-section>
