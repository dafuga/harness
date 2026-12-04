<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubViewSpecDialogOutOfScope' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-view-spec-dialog-out-of-scope">
	<hx-h2>{label}</hx-h2>
</hx-section>
