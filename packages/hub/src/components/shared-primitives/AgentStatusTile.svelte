<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'AgentStatusTile' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="agent-status-tile">
	<hx-h2>{label}</hx-h2>
</hx-section>
