<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubScheduledTopBarActions' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-scheduled-top-bar-actions">
	<hx-h2>{label}</hx-h2>
</hx-section>
