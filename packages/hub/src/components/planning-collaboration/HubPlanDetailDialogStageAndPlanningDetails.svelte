<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubPlanDetailDialogStageAndPlanningDetails' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-plan-detail-dialog-stage-and-planning-details">
	<hx-h2>{label}</hx-h2>
</hx-section>
