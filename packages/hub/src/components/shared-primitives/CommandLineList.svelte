<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'CommandLineList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="command-line-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
