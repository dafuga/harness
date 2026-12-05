<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'ConfirmAnswerButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="confirm-answer-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
