<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PrivateBrowsersRunningBrowsersList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="private-browsers-running-browsers-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
