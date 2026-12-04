<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'CollapsiblePanelHeader' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="collapsible-panel-header">
	<hx-h2>{label}</hx-h2>
</hx-section>
