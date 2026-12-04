<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { summary: '6 · 1 needs you · 3 working', addLabel: 'Add agent' };
</script>

<script lang="ts">
	import AddAgentButton from '../shared-primitives/AddAgentButton.svelte';

	let { summary, addLabel }: { summary: string; addLabel: string } = $props();
</script>

<hx-section class="roster-toolbar" data-harness-component="hub-agents-roster-toolbar">
	<hx-div class="roster-toolbar-row">
		<hx-span class="roster-toolbar-summary">{summary}</hx-span>
		<AddAgentButton label={addLabel} />
	</hx-div>
</hx-section>

<style>
	.roster-toolbar {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
	}

	.roster-toolbar-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		margin: 0;
	}

	.roster-toolbar-summary {
		color: var(--hx-color-text-muted);
		font-size: 13px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.roster-toolbar-row {
			padding: 0 16px;
		}
	}
</style>
