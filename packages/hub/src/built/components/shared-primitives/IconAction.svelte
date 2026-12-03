<!-- @harness-uid u_qdccandjxe -->
<script module lang="ts">
	/** Example values that reproduce the design crop: a fixed square, icon-only control. */
	export const example = { label: 'Snooze reminder' };
</script>

<script lang="ts">
	/**
	 * Icon-only action in a reminder row. It has no visible text: the label is the
	 * accessible name passed in by the composing part.
	 */
	let { label, onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<button type="button" class="icon-action" aria-label={label} {onclick}>
	<svg class="icon-action-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
		<circle cx="12" cy="12" r="9" />
		<path d="M12 7v5l3 2" />
	</svg>
</button>

<style>
	.icon-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: var(--hx-space-44);
		height: var(--hx-space-44);
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.icon-action:focus-visible {
		outline: var(--hx-border-medium) solid var(--hx-color-primary-line);
		outline-offset: var(--hx-border-thin);
	}

	.icon-action-glyph {
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
