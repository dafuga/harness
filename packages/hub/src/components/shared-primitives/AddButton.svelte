<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'AddButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="add-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
