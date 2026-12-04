<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'ValueListItem' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="value-list-item">
	<hx-h2>{label}</hx-h2>
</hx-section>
