<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PageHeader' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="page-header">
	<hx-h2>{label}</hx-h2>
</hx-section>
