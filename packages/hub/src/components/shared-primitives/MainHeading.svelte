<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		heading: 'Enter this code on your iPhone or Mac'
	};
</script>

<script lang="ts">
	let { heading }: { heading: string } = $props();
</script>

<hx-section data-harness-component="main-heading">
	<hx-h1 class="main-heading-title">{heading}</hx-h1>
</hx-section>

<style>
	h1 {
		margin: 0;
		padding: 0;
		width: 448px;
		height: 32px;
		font-size: 26px;
		font-weight: 700;
		line-height: 32px;
		white-space: nowrap;
		color: var(--hx-color-text);
	}
</style>
