<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_z3qk7sxpxv -->
<script module lang="ts">
	export const example = { text: '1 needs you' };
</script>

<script lang="ts">
	import Pill from '$shared/explorer-ui/explorer-kit/Pill.svelte';

	let { text }: { text: string } = $props();
</script>

<Pill tone="hub-attention-badge">
	{#snippet children()}
		<hx-span class="hub-attention-badge-mark" aria-hidden="true"></hx-span>
		<hx-span data-harness-component="attention-badge">{text}</hx-span>
	{/snippet}
</Pill>

<style>
	:global(.hub-attention-badge) {
		display: inline-flex;
		align-items: center;
		flex: none;
		gap: 6px;
		box-sizing: border-box;
		height: 22px;
		padding: 0 8px;
		border: 1px solid var(--hx-color-accent);
		border-radius: 999px;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-accent);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}
	/* The leading state mark: an 8px square turned 45 degrees, as the design draws it. */
	.hub-attention-badge-mark {
		display: inline-block;
		flex: none;
		box-sizing: border-box;
		width: 8px;
		height: 8px;
		border-radius: 2px;
		background: currentColor;
		transform: rotate(45deg);
	}
</style>
