<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubViewSpecDialogFlow' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-view-spec-dialog-flow">
	<hx-h2>{label}</hx-h2>
</hx-section>
