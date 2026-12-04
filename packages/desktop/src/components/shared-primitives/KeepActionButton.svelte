<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'KeepActionButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="keep-action-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
