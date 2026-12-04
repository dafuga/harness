<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PageTitleHeading' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="page-title-heading">
	<hx-h2>{label}</hx-h2>
</hx-section>
