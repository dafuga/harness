<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2avx2j2mxb -->
<script module lang="ts">
	export const example = { label: 'New plan' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="new-plan-button" data-harness-component="new-plan-button"
	>{label}</hx-button
>

<style>
	.new-plan-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 98px;
		height: 34px;
		min-width: 0;
		margin: 0;
		padding: 0 14px;
		border: 1px solid var(--hx-color-text);
		border-radius: 9px;
		background: var(--hx-color-text);
		color: var(--panel);
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
