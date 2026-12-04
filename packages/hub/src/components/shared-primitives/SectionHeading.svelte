<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Area' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-section data-harness-component="section-heading">
	<hx-h2>{label}</hx-h2>
</hx-section>

<style>
	[data-harness-component='section-heading'] {
		display: block;
		margin: 0;
		padding: 0;
		background: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
	}

	[data-harness-component='section-heading'] h2 {
		display: block;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 600;
		line-height: 16px;
		height: 16px;
		white-space: nowrap;
	}
</style>
