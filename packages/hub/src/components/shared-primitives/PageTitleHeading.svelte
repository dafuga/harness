<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_zmrqtf7wb3 -->
<script module lang="ts">
	export const example = {
		label: 'Harness · Designs'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-section data-harness-component="page-title-heading">
	<hx-h1 class="page-title-heading">{label}</hx-h1>
</hx-section>

<style>
	.page-title-heading {
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		box-sizing: border-box;
		width: 184px;
		height: 24px;
		overflow: visible;
		color: var(--hx-color-text);
		font-size: 18px;
		font-weight: 700;
		line-height: 24px;
		white-space: nowrap;
	}
</style>
