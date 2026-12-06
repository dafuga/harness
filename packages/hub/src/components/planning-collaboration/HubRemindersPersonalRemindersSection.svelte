<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersPersonalRemindersSection' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-personal-reminders-section">
	<hx-h2>{label}</hx-h2>
</hx-section>
