<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubSignInHarnessLogo' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-sign-in-harness-logo">
	<hx-h2>{label}</hx-h2>
</hx-section>
