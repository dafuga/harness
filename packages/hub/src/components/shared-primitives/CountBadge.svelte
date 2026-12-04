<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_aovn62ekzv -->
<script module lang="ts">
	export const example = { count: 6 };
</script>

<script lang="ts">
	let { count }: { count: number } = $props();
</script>

<hx-span class="count-badge" data-harness-component="count-badge">{count}</hx-span>

<style>
	.count-badge {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 8px;
		height: 16px;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-primary-ink);
		font-family: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-bold);
		line-height: 16px;
		white-space: nowrap;
	}
</style>
