<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_uomoxcwmva -->
<script module lang="ts">
	export const example = {
		text: 'Nothing you type is recorded or logged; the agent sees only that the step finished.'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-p class="privacy-note" data-harness-component="private-takeover-dialog-privacy-note">
	<hx-svg
		class="privacy-note__icon"
		width="15"
		height="15"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<hx-svg-path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"></hx-svg-path>
		<hx-svg-path d="M9 12l2 2 4-4"></hx-svg-path>
	</hx-svg>
	<hx-span class="privacy-note__text">{text}</hx-span>
</hx-p>

<style>
	.privacy-note {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		margin: 0;
		font-size: 13px;
		font-weight: 400;
		line-height: 1.45;
		color: var(--hx-color-text-muted);
	}

	.privacy-note__icon {
		flex: none;
		width: 15px;
		height: 15px;
		margin-top: 1px;
		color: var(--hx-color-text-muted);
		box-sizing: content-box;
		padding: 0;
		border: 0;
	}

	.privacy-note__text {
		display: block;
		min-width: 0;
		flex: 1 1 auto;
		font-size: 13px;
		font-weight: 400;
		color: var(--hx-color-text-muted);
	}
</style>
