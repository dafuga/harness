<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersSummaryAndNewReminderBar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-summary-and-new-reminder-bar">
	<hx-h2>{label}</hx-h2>
</hx-section>
