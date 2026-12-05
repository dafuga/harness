<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubScheduledTopBarTitle' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-scheduled-top-bar-title">
	<hx-h2>{label}</hx-h2>
</hx-section>
