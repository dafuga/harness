<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jf347cni4e -->
<script module lang="ts">
	export const example = { text: 'Show done' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="done-filter-toggle" data-harness-component="done-filter-toggle">{text}</hx-span>

<style>
	.done-filter-toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 102px;
		height: 30px;
		padding: var(--hx-space-6) var(--hx-space-12);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}
</style>
