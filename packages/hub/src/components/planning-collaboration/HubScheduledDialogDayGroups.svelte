<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubScheduledDialogDayGroups' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-scheduled-dialog-day-groups">
	<hx-h2>{label}</hx-h2>
</hx-section>
