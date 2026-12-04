<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { text: 'Blocked' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-div data-harness-component="status-dot-label" class="status-dot-label">
	<hx-svg class="status-dot" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
		<hx-svg-circle cx="4" cy="4" r="3" />
	</hx-svg>
	<hx-span class="status-dot-label-text">{text}</hx-span>
</hx-div>

<style>
	.status-dot-label {
		/* The design row is 149px wide; the dot and word sit at its left edge. */
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		width: 149px;
		min-height: 18px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		box-shadow: none;
	}

	.status-dot {
		display: block;
		flex: 0 0 auto;
		width: 8px;
		height: 8px;
		margin: 0;
		padding: 0;
		fill: var(--hx-color-warning-fill);
	}

	.status-dot-label-text {
		margin: 0;
		padding: 0;
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-medium);
		line-height: var(--hx-style-leading-normal);
		color: var(--hx-color-text-supporting);
		white-space: nowrap;
	}
</style>
