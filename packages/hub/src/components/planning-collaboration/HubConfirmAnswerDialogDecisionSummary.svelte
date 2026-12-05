<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubConfirmAnswerDialogDecisionSummary' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-confirm-answer-dialog-decision-summary">
	<hx-h2>{label}</hx-h2>
</hx-section>
