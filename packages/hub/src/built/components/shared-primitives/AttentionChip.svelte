<!-- @harness-uid u_ewkhjl4y5e -->
<script module lang="ts">
	export const example = { label: 'Laptop overloaded', leading: 'monitor' };
</script>

<script lang="ts">
	let {
		label,
		leading
	}: {
		label: string;
		leading: 'monitor' | 'dot';
	} = $props();
</script>

<span class="attention-chip">
	{#if leading === 'monitor'}
		<svg class="attention-chip-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
			<rect
				x="2"
				y="3"
				width="12"
				height="8"
				rx="1.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.4"
			/>
			<path
				d="M6 14h4M8 11v3"
				fill="none"
				stroke="currentColor"
				stroke-width="1.4"
				stroke-linecap="round"
			/>
		</svg>
	{:else}
		<span class="attention-chip-dot" aria-hidden="true"></span>
	{/if}
	<span class="attention-chip-label">{label}</span>
</span>

<style>
	.attention-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
		padding: var(--hx-space-4) var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-warning-line);
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-tight);
		white-space: nowrap;
	}

	.attention-chip-icon {
		flex: none;
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		color: var(--hx-color-text-supporting);
	}

	.attention-chip-dot {
		flex: none;
		width: var(--hx-space-6);
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-warning);
	}
</style>
