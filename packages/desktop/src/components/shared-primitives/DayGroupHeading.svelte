<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'DayGroupHeading' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="day-group-heading">
	<hx-h2>{label}</hx-h2>
</hx-section>
