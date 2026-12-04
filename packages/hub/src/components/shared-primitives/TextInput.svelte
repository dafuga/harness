<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'TextInput' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="text-input">
	<hx-h2>{label}</hx-h2>
</hx-section>
