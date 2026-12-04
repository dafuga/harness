<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubAgentsRosterToolbar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-agents-roster-toolbar">
	<hx-h2>{label}</hx-h2>
</hx-section>
