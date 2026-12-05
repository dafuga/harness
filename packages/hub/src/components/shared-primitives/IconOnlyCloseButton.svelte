<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'IconOnlyCloseButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="icon-only-close-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
