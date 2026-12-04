<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'movement' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-span class="tag-chip" data-harness-component="tag-chip">{label}</hx-span>

<style>
	.tag-chip {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		height: 21px;
		padding: 3px var(--hx-space-8);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		line-height: 1;
		white-space: nowrap;
	}
</style>
