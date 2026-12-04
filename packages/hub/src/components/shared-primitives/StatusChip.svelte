<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Laptop overloaded' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-span data-harness-component="status-chip" class="status-chip">
	<hx-svg class="status-chip-icon" viewBox="0 0 16 16" aria-hidden="true">
		<hx-svg-rect x="2" y="3" width="12" height="8" rx="1.2" />
		<hx-svg-path d="M6 14h4M8 11v3" />
	</hx-svg>
	{label}
</hx-span>

<style>
	.status-chip {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		min-width: 0;
		padding: 0 12px;
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 999px;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
	}

	.status-chip-icon {
		flex: none;
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
	}
</style>
