<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Get a new code' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="text-button" data-harness-component="text-button">{label}</hx-button
>

<style>
	.text-button {
		box-sizing: border-box;
		min-width: 146px;
		height: 40px;
		margin: 0;
		padding: var(--hx-space-12) var(--hx-space-20);
		border: 1px solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
