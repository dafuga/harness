<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PrivateBrowsersPageTitle' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="private-browsers-page-title">
	<hx-h2>{label}</hx-h2>
</hx-section>
