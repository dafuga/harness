<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersTopBar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-top-bar">
	<hx-h2>{label}</hx-h2>
</hx-section>
