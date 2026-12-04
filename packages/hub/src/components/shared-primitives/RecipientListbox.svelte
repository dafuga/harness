<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Chief of Staff' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-span class="recipient-option" role="option" aria-selected="true">{label}</hx-span>

<style>
	.recipient-option {
		display: inline-block;
		box-sizing: border-box;
		width: auto;
		height: auto;
		margin: 0;
		padding: 5px 10px;
		border: 1px solid var(--hx-color-option-line);
		border-radius: 999px;
		background: var(--hx-color-ask);
		color: var(--hx-color-text);
		font-size: 12px;
		font-weight: 600;
		line-height: 16px;
		white-space: nowrap;
	}
</style>
