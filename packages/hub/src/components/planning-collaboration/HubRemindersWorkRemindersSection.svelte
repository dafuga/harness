<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersWorkRemindersSection' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-work-reminders-section">
	<hx-h2>{label}</hx-h2>
</hx-section>
