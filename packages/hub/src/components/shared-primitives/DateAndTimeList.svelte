<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'DateAndTimeList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="date-and-time-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
