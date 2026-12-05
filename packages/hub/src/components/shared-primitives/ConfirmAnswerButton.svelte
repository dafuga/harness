<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_nsvusa3vse -->
<script module lang="ts">
	export const example = { label: 'Confirm answer' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button
	type="button"
	class="confirm-answer-button"
	data-harness-component="confirm-answer-button">{label}</hx-button
>

<style>
	.confirm-answer-button {
		box-sizing: border-box;
		width: 134px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 8px 16px 8px 16px;
		border: 1px solid var(--hx-color-primary-line-strong);
		border-radius: 7px;
		background: var(--hx-color-primary-tint);
		color: var(--hx-color-primary-ink);
		font-size: 13px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: 15.6px;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
