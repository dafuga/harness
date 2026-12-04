<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'People' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-section data-harness-component="section-heading">
	<hx-h2>{label}</hx-h2>
</hx-section>

<style>
	section {
		margin: 0;
		padding: 0;
	}

	h2 {
		display: block;
		width: max-content;
		height: 20px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hx-color-text);
		font-size: 17px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
