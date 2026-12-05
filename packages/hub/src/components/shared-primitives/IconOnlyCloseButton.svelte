<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Close' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="icon-only-close-button" aria-label={label}>
	<hx-svg
		class="icon-only-close-button-icon"
		viewBox="0 0 16 16"
		width="16"
		height="16"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path d="M4 4l8 8M12 4l-8 8"></hx-svg-path>
	</hx-svg>
</hx-button>

<style>
	.icon-only-close-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		width: 40px;
		height: 40px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-info-line);
		border-radius: 10px;
		background: var(--hx-color-surface);
		cursor: pointer;
	}

	.icon-only-close-button-icon {
		display: block;
		width: 16px;
		height: 16px;
		color: var(--hx-color-chip-grey-text);
	}
</style>
