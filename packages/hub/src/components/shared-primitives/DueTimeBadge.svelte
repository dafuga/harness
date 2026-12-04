<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'DueTimeBadge' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="due-time-badge">
	<hx-h2>{label}</hx-h2>
</hx-section>
