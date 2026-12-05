<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_6zdubev5ki -->
<script module lang="ts">
	export const example = { label: 'Deny' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="deny-button" data-harness-component="deny-button">{label}</hx-button
>

<style>
	button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: auto;
		min-width: 69px;
		height: 40px;
		min-height: 40px;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
