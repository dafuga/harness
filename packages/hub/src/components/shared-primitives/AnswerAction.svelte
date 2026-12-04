<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_zyghbq5di5 -->
<script module lang="ts">
	export const example = { label: 'Answer' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="answer-action" type="button" data-harness-component="answer-action"
	>{label}</hx-button
>

<style>
	.answer-action {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 70px;
		height: 28px;
		min-width: 0;
		margin: 0;
		padding: 0px 10px 0px 10px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 6px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text-supporting);
		font-family: inherit;
		font-size: 13px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
