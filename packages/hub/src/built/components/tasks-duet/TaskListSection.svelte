<script module lang="ts">
	export const example = {
		title: 'Important',
		count: 3,
		expanded: true
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		count,
		expanded = true,
		onToggle,
		children
	}: {
		title: string;
		count: number;
		expanded?: boolean;
		onToggle?: () => void;
		children?: Snippet;
	} = $props();
</script>

<section class="duet-section" aria-label={title}>
	<button type="button" class="duet-section-header" aria-expanded={expanded} onclick={onToggle}>
		<svg class="duet-chevron" class:open={expanded} viewBox="0 0 24 24" aria-hidden="true">
			<path d="M9 6l6 6-6 6" />
		</svg>
		<span class="duet-section-title">{title}</span>
		<span class="duet-section-count">{count}</span>
	</button>
	{#if expanded && children}
		<div class="duet-section-items">
			{@render children()}
		</div>
	{/if}
</section>

<style>
	.duet-section {
		display: grid;
		gap: var(--hx-space-2);
	}

	.duet-section-header {
		display: flex;
		align-items: center;
		gap: var(--hx-space-6);
		min-height: var(--hx-space-44);
		width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-semibold);
		text-align: left;
		cursor: pointer;
	}

	.duet-section-count {
		color: var(--hx-color-text-muted);
		font-weight: var(--hx-style-weight-medium);
	}

	.duet-chevron {
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		color: var(--hx-color-text-muted);
		fill: none;
		stroke: currentColor;
		stroke-width: var(--hx-border-thick);
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform var(--hx-motion-fast) var(--hx-motion-ease);
	}

	.duet-chevron.open {
		transform: rotate(90deg);
	}

	.duet-section-items {
		display: grid;
		gap: var(--hx-space-2);
	}
</style>
