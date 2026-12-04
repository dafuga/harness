<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'ToggleSwitch' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="toggle-switch">
	<hx-h2>{label}</hx-h2>
</hx-section>
