<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubScheduledDaySections' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-scheduled-day-sections">
	<hx-h2>{label}</hx-h2>
</hx-section>
