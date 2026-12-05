<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'ProgressTrackAndFill' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="progress-track-and-fill">
	<hx-h2>{label}</hx-h2>
</hx-section>
