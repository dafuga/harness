<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'ResourceBreakdownCard' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="resource-breakdown-card">
	<hx-h2>{label}</hx-h2>
</hx-section>
