<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubListsScopeToggle' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-lists-scope-toggle">
	<hx-h2>{label}</hx-h2>
</hx-section>
