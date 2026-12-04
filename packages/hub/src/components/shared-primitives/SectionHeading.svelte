<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'TODAY' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-h3 data-harness-component="section-heading">{label}</hx-h3>

<style>
	[data-harness-component='section-heading'] {
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: var(--hx-style-weight-bold);
		line-height: 16px;
		white-space: nowrap;
	}
</style>
