<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'VaultRequestReviewDialogRequiredVerificationCode' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="vault-request-review-dialog-required-verification-code">
	<hx-h2>{label}</hx-h2>
</hx-section>
