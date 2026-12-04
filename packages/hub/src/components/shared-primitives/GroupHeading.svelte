<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'GroupHeading' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="group-heading">
	<hx-h2>{label}</hx-h2>
</hx-section>
