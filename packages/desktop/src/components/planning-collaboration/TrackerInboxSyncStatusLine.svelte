<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'TrackerInboxSyncStatusLine' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="tracker-inbox-sync-status-line">
	<hx-h2>{label}</hx-h2>
</hx-section>
