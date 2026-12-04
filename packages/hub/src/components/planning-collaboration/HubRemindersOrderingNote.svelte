<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubRemindersOrderingNote' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-ordering-note">
	<hx-h2>{label}</hx-h2>
</hx-section>
