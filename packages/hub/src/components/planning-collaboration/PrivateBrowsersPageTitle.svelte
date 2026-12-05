<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jscbetq4ey -->
<script module lang="ts">
	export const example = { title: 'Private browsers' };
</script>

<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<hx-section data-harness-component="private-browsers-page-title">
	<hx-h1>{title}</hx-h1>
</hx-section>

<style>
	section {
		margin: 0;
		padding: 0;
	}

	h1 {
		margin: 0;
		padding: 0;
		font-size: 26px;
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 1.2;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		section {
			padding: 18px 16px 0;
		}

		h1 {
			font-size: 20px;
			font-weight: 700;
			letter-spacing: normal;
			line-height: normal;
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
</style>
