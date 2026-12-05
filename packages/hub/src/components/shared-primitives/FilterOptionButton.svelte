<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'FilterOptionButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="filter-option-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
