<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2jd2po6xe5 -->
<script module lang="ts">
	export const example = { text: '2 duplicates merged' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="duplicate-count-tag" data-harness-component="duplicate-count-tag">{text}</hx-span>

<style>
	.duplicate-count-tag {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 145px;
		height: 22px;
		margin: 0;
		padding: 2px 8px;
		border: 1px solid var(--hx-color-info-line);
		border-radius: 999px;
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
		font-size: 11px;
		font-weight: 600;
		line-height: 16px;
		white-space: nowrap;
	}
</style>
