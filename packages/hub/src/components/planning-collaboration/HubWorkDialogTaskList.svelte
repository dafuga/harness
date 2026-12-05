<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubWorkDialogTaskList' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-work-dialog-task-list">
	<hx-h2>{label}</hx-h2>
</hx-section>
