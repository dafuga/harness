<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'NewDeviceAccessDialogRequestDetails' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="new-device-access-dialog-request-details">
	<hx-h2>{label}</hx-h2>
</hx-section>
