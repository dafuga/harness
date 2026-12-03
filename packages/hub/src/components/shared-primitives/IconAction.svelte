<script module lang="ts">
	// The approved crop has no text, count or state: the control is a fixed
	// unfilled circle with one check glyph, so there is nothing to pass in.
	export const example = {};
</script>

<span class="icon-action" aria-hidden="true">
	<svg viewBox="0 0 16 16" focusable="false">
		<path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
	</svg>
</span>

<style>
	.icon-action {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-28);
		height: var(--hx-space-28);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-round);
		color: var(--hx-color-text-muted);
		background: transparent;
	}

	svg {
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
