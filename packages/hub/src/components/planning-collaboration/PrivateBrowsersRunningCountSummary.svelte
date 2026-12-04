<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PrivateBrowsersRunningCountSummary' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="private-browsers-running-count-summary">
	<hx-h2>{label}</hx-h2>
</hx-section>
