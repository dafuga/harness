<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'ProgressBar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="progress-bar">
	<hx-h2>{label}</hx-h2>
</hx-section>
