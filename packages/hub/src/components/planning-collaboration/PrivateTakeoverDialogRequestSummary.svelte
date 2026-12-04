<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PrivateTakeoverDialogRequestSummary' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="private-takeover-dialog-request-summary">
	<hx-h2>{label}</hx-h2>
</hx-section>
