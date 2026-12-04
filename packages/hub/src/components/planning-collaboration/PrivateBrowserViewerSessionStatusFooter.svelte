<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'Hidden on daniel-primary-mbp · agent driving · task Rotate OpenAI key'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-div data-harness-component="private-browser-viewer-session-status-footer">
	<hx-p class="session-status-text">{text}</hx-p>
</hx-div>

<style>
	.session-status-text {
		margin: 0;
		padding: 0 var(--hx-space-2);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: 400;
		line-height: var(--hx-style-leading-tight);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.session-status-text {
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
</style>
