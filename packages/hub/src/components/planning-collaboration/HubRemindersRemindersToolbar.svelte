<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersRemindersToolbar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-reminders-toolbar">
	<hx-h2>{label}</hx-h2>
</hx-section>
