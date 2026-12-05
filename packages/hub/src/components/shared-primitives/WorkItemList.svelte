<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'WorkItemList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="work-item-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
