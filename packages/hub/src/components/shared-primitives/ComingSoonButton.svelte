<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Mac app coming soon' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="coming-soon-button" data-harness-component="coming-soon-button">
	<hx-span class="coming-soon-label">{label}</hx-span>
</hx-button>

<style>
	.coming-soon-button {
		box-sizing: border-box;
		width: 179px;
		height: 36px;
		min-width: 0;
		margin: 0;
		padding: 0 var(--hx-space-16) 0 var(--hx-space-16);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-compact);
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
		cursor: default;
	}

	.coming-soon-label {
		display: block;
		white-space: nowrap;
	}
</style>
