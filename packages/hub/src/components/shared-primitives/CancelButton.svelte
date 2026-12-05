<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Cancel' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" data-harness-component="cancel-button">{label}</hx-button>

<style>
	button {
		box-sizing: border-box;
		width: 84px;
		height: 40px;
		margin: 0;
		padding: 0px 18px 0px 18px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
