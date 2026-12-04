<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubSignInSignInHelperText' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-sign-in-sign-in-helper-text">
	<hx-h2>{label}</hx-h2>
</hx-section>
