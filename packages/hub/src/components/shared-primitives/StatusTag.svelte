<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yudvo5vuwj -->
<script module lang="ts">
	export const example = { text: 'Needs you' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span data-harness-component="status-tag" class="status-tag">{text}</hx-span>

<style>
	.status-tag {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		height: 20px;
		margin: 0;
		padding: 0 8px;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-error-soft);
		color: var(--hx-color-text);
		font-size: 11px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
