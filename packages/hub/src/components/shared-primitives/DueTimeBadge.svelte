<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mkps2fnvb7 -->
<script module lang="ts">
	export const example = { text: 'in 25m' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span data-harness-component="due-time-badge" class="due-time-badge">{text}</hx-span>

<style>
	.due-time-badge {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		width: auto;
		min-width: 48px;
		max-width: 120px;
		height: 19px;
		margin: 0;
		padding: 3px 9px;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-size: 11px;
		font-weight: 600;
		line-height: 13px;
		white-space: nowrap;
	}
</style>
