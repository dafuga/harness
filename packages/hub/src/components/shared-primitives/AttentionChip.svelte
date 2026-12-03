<script module lang="ts">
	export const example = {
		label: 'Laptop overloaded'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<span class="attention-chip">
	<svg
		class="attention-chip__icon"
		viewBox="0 0 16 16"
		width="12"
		height="12"
		aria-hidden="true"
		focusable="false"
	>
		<rect
			x="2"
			y="3"
			width="12"
			height="8"
			rx="1"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
		/>
		<rect x="0.5" y="12" width="15" height="2" rx="1" fill="currentColor" />
	</svg>
	<span class="attention-chip__label">{label}</span>
</span>

<style>
	.attention-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-1, 4px);
		padding: var(--hx-space-0-5, 2px) var(--hx-space-2, 8px);
		border-radius: var(--hx-radius-pill, 999px);
		background: var(--hx-attention-bg);
		color: var(--hx-attention-fg);
		font-size: var(--hx-font-size-sm, 12px);
		line-height: var(--hx-line-height-sm, 1.4);
		white-space: nowrap;
	}

	.attention-chip__icon {
		flex: none;
	}

	.attention-chip__label {
		overflow: visible;
	}
</style>
