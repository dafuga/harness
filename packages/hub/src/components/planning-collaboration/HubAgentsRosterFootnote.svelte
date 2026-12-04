<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubAgentsRosterFootnote' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-agents-roster-footnote">
	<hx-h2>{label}</hx-h2>
</hx-section>
