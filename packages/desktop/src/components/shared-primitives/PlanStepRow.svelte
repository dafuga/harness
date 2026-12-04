<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PlanStepRow' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="plan-step-row">
	<hx-h2>{label}</hx-h2>
</hx-section>
