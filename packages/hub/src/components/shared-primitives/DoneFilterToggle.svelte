<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fzpvjddone -->
<script module lang="ts">
	export const example = { label: 'Show done', checked: false };
</script>

<script lang="ts">
	let { label, checked }: { label: string; checked: boolean } = $props();
</script>

<hx-span
	data-harness-component="done-filter-toggle"
	class="done-filter-toggle"
	role="switch"
	aria-checked={checked}>{label}</hx-span
>

<style>
	.done-filter-toggle {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		height: 28px;
		margin: 0;
		padding: 6px 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 700;
		line-height: 14px;
		white-space: nowrap;
	}
</style>
