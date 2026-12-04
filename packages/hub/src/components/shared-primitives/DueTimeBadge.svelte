<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fzpvjddueb -->
<script module lang="ts">
	export const example = { text: 'in 25m' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span data-harness-component="due-time-badge" class="due-time-badge">{text}</hx-span>

<style>
	.due-time-badge {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		height: 19px;
		margin: 0;
		padding: 3px 9px;
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-size: 11px;
		font-weight: 700;
		line-height: 13px;
		white-space: nowrap;
	}
</style>
