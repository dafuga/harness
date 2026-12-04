<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'SignedInAccountPanel' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="signed-in-account-panel">
	<hx-h2>{label}</hx-h2>
</hx-section>
