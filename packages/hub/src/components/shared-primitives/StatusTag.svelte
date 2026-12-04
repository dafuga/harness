<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'StatusTag' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="status-tag">
	<hx-h2>{label}</hx-h2>
</hx-section>
