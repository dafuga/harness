<script module lang="ts">
	// Example data reproducing the design crop. The crop shows no text, so the
	// only prop is the accessible name, which is not visible text.
	export const example = { label: 'Mark done' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<button type="button" class="icon-action" aria-label={label}>
	<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
		<path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
	</svg>
</button>

<style>
	.icon-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 1px solid var(--hx-color-border);
		border-radius: 50%;
		background: none;
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.icon-action svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
