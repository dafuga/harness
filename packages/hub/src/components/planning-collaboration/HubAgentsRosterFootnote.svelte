<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		note: 'Chief of Staff first, then agents that need you, working, idle, offline. Open chat opens the chat dock in the bottom-right corner; Add agent opens the existing dialog for adding or removing a session.'
	};
</script>

<script lang="ts">
	let { note }: { note: string } = $props();
</script>

<hx-section data-harness-component="hub-agents-roster-footnote" class="roster-footnote">
	<hx-p class="roster-footnote-note">{note}</hx-p>
</hx-section>

<style>
	.roster-footnote {
		margin: 0;
		padding: 0;
	}

	.roster-footnote-note {
		margin: 0;
		padding: 0 0 0 9px;
		border-left: 1px solid var(--hx-color-border-strong);
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.roster-footnote,
		.roster-footnote-note {
			display: none !important;
		}
	}
</style>
