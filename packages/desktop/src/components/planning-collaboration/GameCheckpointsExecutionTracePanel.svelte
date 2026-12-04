<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'GameCheckpointsExecutionTracePanel' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="game-checkpoints-execution-trace-panel">
	<hx-h2>{label}</hx-h2>
</hx-section>
