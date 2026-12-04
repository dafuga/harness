<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { text: 'Paused' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="paused-status-badge" data-harness-component="paused-status-badge">
	<hx-svg
		class="paused-status-badge-icon"
		viewBox="0 0 16 16"
		width="16"
		height="16"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-rect x="4" y="3" width="2.6" height="10" rx="0.6" fill="currentColor"></hx-svg-rect>
		<hx-svg-rect x="9.4" y="3" width="2.6" height="10" rx="0.6" fill="currentColor"></hx-svg-rect>
	</hx-svg>
	<hx-span class="paused-status-badge-text">{text}</hx-span>
</hx-span>

<style>
	.paused-status-badge {
		display: inline-flex;
		box-sizing: border-box;
		align-items: center;
		gap: 3px;
		height: 24px;
		padding: 4px 9px 4px 9px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 999px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-chip-grey-text);
		font-size: 12px;
		font-weight: 600;
		line-height: 14px;
		white-space: nowrap;
	}

	.paused-status-badge-icon {
		display: block;
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
		margin: -1px 0 -1px -1px;
	}

	.paused-status-badge-text {
		display: inline-block;
		white-space: nowrap;
	}
</style>
