<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_wcfk2e57om -->
<script module lang="ts">
	/** Example data that reproduces the approved design crop. */
	export const example = { text: 'Online, checked 12s ago' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="broker-status-badge" data-harness-component="broker-status-badge">
	<hx-svg class="broker-status-dot" viewBox="0 0 6 6" aria-hidden="true" focusable="false">
		<hx-svg-circle cx="3" cy="3" r="3"></hx-svg-circle>
	</hx-svg>
	<hx-span class="broker-status-text">{text}</hx-span>
</hx-span>

<style>
	.broker-status-badge {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		box-sizing: border-box;
		min-height: 21px;
		padding: 3px 9px;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-chip-run);
		color: var(--hx-color-success-ink);
		font-size: 11px;
		font-weight: 600;
		line-height: 15px;
		white-space: nowrap;
	}

	.broker-status-dot {
		display: block;
		flex: 0 0 8px;
		width: 8px;
		height: 8px;
		fill: currentColor;
	}

	.broker-status-text {
		display: inline-block;
	}
</style>
