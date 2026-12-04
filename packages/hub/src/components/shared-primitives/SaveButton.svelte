<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Save' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="save-button" type="button" data-harness-component="save-button">{label}</hx-button
>

<style>
	.save-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 36px;
		min-width: 0;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-gold);
		border-radius: 8px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
