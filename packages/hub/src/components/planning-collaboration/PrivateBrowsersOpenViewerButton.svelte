<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PrivateBrowsersOpenViewerButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="private-browsers-open-viewer-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
