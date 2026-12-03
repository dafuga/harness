<script module lang="ts">
	export const example = {
		text: 'Laptop overloaded'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<span class="attention-chip">
	<svg
		class="attention-chip__icon"
		viewBox="0 0 16 16"
		width="14"
		height="14"
		aria-hidden="true"
		focusable="false"
	>
		<rect
			x="2.5"
			y="3"
			width="11"
			height="7.5"
			rx="1"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
		/>
		<path
			d="M1 13.5h14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
	</svg>
	<span class="attention-chip__text">{text}</span>
</span>

<style>
	.attention-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
		padding: var(--hx-space-2) var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-warning-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-inline);
		line-height: 1.2;
		white-space: nowrap;
	}

	.attention-chip__icon {
		flex: none;
		color: var(--hx-color-warning);
	}
</style>
