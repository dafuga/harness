<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hstelifajg -->
<script module lang="ts">
	export const example = { text: 'spec' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="status-chip" data-harness-component="status-chip">{text}</hx-span>

<style>
	.status-chip {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		width: auto;
		min-width: 46px;
		height: 22px;
		margin: 0;
		padding: 0 9px;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 22px;
		white-space: nowrap;
	}
</style>
