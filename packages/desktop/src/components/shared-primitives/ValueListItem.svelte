<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { value: 'x, y, choice' };
</script>

<script lang="ts">
	let { value }: { value: string } = $props();
</script>

<hx-li class="value-list-item">{value}</hx-li>

<style>
	.value-list-item {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		min-width: 85px;
		height: 26px;
		margin: 0;
		padding: 0 10px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-size: 12px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
		list-style: none;
	}
</style>
