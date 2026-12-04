<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'SignedInStatusBadge' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="signed-in-status-badge">
	<hx-h2>{label}</hx-h2>
</hx-section>
