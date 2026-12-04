<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'MetaTagChip' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="meta-tag-chip">
	<hx-h2>{label}</hx-h2>
</hx-section>
