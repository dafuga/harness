<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubTaskDetailStatusBadge' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-task-detail-status-badge">
	<hx-h2>{label}</hx-h2>
</hx-section>
