<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'VaultRequestReviewDialogCommandDetails' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="vault-request-review-dialog-command-details">
	<hx-h2>{label}</hx-h2>
</hx-section>
