<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubTasksNewTaskButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-tasks-new-task-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
