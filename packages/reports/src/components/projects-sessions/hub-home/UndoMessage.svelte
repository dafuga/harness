<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let { message, undo }: { message: string; undo?: () => void } = $props();
</script>

<hx-div role="status" data-part="UndoMessage" data-harness-component="undo-message">
	{message}
	{#if undo}<hx-button type="button" onclick={undo}>Undo</hx-button>{/if}
</hx-div>

<style>
	div {
		position: fixed;
		bottom: calc(var(--hx-space-76) + env(safe-area-inset-bottom));
		left: 50%;
		transform: translateX(-50%);
		z-index: var(--hx-layer-sheet-scrim);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-14);
		background: var(--hx-color-inverse);
		color: var(--hx-color-inverse-text);
		padding: var(--hx-space-4) var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-medium);
		box-shadow: var(--hx-shadow-float);
		width: max-content;
		max-width: calc(100vw - var(--hx-space-24));
		box-sizing: border-box;
		min-height: 44px;
		overflow-wrap: anywhere;
	}
	button {
		font: inherit;
		font-weight: var(--hx-style-weight-bold);
		text-decoration: underline;
		background: transparent;
		color: inherit;
		cursor: pointer;
		border: 0;
		min-height: 44px;
		flex: none;
	}
</style>
