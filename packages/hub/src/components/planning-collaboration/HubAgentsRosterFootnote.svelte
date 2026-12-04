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

<hx-section class="roster-footnote" data-harness-component="hub-agents-roster-footnote">
	<hx-p class="roster-footnote-note">{note}</hx-p>
</hx-section>

<style>
	.roster-footnote {
		margin: 0;
		padding: 0;
	}

	.roster-footnote-note {
		margin: 0;
		box-sizing: border-box;
		width: 100%;
		height: 16px;
		border-left: 1px solid var(--hx-color-border-strong);
		border-radius: 0;
		padding: 0 0 0 9px;
		font-family: var(--hx-font-family-body);
		font-size: 12px;
		font-weight: 400;
		font-style: normal;
		letter-spacing: 0;
		line-height: 16px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
		-webkit-font-smoothing: antialiased;
	}

	@media (max-width: 600px) {
		.roster-footnote {
			display: none;
		}
	}
</style>
