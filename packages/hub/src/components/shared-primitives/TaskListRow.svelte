<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'TaskListRow' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="task-list-row">
	<hx-h2>{label}</hx-h2>
</hx-section>
