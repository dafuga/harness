<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'CloseIconButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="close-icon-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
