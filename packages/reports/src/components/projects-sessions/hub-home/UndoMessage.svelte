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
		bottom: calc(76px + env(safe-area-inset-bottom));
		left: 50%;
		transform: translateX(-50%);
		z-index: var(--hx-layer-sheet-scrim, 20);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		background: var(--hx-color-inverse, #f5f4f1);
		color: var(--hx-color-inverse-text, #191919);
		padding: 4px 16px;
		border-radius: 99px;
		font-size: 14px;
		font-weight: 550;
		box-shadow: var(--hx-shadow-float);
		width: max-content;
		max-width: calc(100vw - 24px);
		box-sizing: border-box;
		min-height: 44px;
		overflow-wrap: anywhere;
	}
	button {
		font: inherit;
		font-weight: 700;
		text-decoration: underline;
		background: transparent;
		color: inherit;
		cursor: pointer;
		border: 0;
		min-height: 44px;
		flex: none;
	}
</style>
