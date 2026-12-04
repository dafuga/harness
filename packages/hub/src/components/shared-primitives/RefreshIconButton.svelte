<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'RefreshIconButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="refresh-icon-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
