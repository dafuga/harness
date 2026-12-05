<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_xceyrzhzsl -->
<script module lang="ts">
	export const example = { label: 'Done' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="done-button" data-harness-component="done-button">{label}</hx-button
>

<style>
	.done-button {
		box-sizing: border-box;
		width: 59px;
		height: 32px;
		min-width: 0;
		margin: 0;
		padding: 0 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 600;
		line-height: 30px;
		white-space: nowrap;
		text-align: center;
		box-shadow: none;
	}
</style>
