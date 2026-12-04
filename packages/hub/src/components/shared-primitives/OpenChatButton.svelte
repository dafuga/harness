<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Open chat' };
</script>

<script lang="ts">
	let { label, onActivate }: { label: string; onActivate?: () => void } = $props();
</script>

<hx-div data-harness-component="open-chat-button">
	<hx-button type="button" class="open-chat-button" onclick={() => onActivate?.()}
		>{label}</hx-button
	>
</hx-div>

<style>
	.open-chat-button {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		max-width: 342px;
		height: 42px;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: 13px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
		appearance: none;
	}
</style>
