<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubDesignsDesignCanvasList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-designs-design-canvas-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
