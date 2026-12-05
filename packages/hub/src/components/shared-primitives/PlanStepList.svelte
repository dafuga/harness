<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PlanStepList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="plan-step-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
