<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubListsTopBar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-lists-top-bar">
	<hx-h2>{label}</hx-h2>
</hx-section>
