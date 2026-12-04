<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'NewPlanButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="new-plan-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
