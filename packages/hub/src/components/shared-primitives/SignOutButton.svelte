<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'SignOutButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="sign-out-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
