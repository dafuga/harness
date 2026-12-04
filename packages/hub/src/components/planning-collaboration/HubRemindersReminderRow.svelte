<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersReminderRow' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-reminder-row">
	<hx-h2>{label}</hx-h2>
</hx-section>
