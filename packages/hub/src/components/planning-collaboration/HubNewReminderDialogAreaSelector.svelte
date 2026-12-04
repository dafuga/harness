<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubNewReminderDialogAreaSelector' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-new-reminder-dialog-area-selector">
	<hx-h2>{label}</hx-h2>
</hx-section>
