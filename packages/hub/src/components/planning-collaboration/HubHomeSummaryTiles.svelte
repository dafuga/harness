<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubHomeSummaryTiles' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-home-summary-tiles">
	<hx-h2>{label}</hx-h2>
</hx-section>
