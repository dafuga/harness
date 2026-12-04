<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Deny' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="deny-button" data-harness-component="deny-button">{label}</hx-button
>

<style>
	.deny-button {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 471px;
		max-width: 100%;
		height: 46px;
		margin: 0;
		padding: 12px 16px 12px 16px;
		border: 1px solid var(--hx-color-error-line);
		border-radius: 10px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-error-ink);
		font: inherit;
		font-size: 15px;
		font-weight: 700;
		line-height: 1.2;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
