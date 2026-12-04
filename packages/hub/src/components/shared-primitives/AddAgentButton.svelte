<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Add agent' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="add-agent-button" data-harness-component="add-agent-button">{label}</hx-button>

<style>
	.add-agent-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 99px;
		height: 42px;
		margin: 0;
		padding: 0 16px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
	}
</style>
