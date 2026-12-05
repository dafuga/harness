<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'AlertChip' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="alert-chip">
	<hx-h2>{label}</hx-h2>
</hx-section>
