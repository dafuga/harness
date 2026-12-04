<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'DialogFrame' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="dialog-frame">
	<hx-h2>{label}</hx-h2>
</hx-section>
