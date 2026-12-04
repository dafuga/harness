<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'DoneFilterToggle' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="done-filter-toggle">
	<hx-h2>{label}</hx-h2>
</hx-section>
