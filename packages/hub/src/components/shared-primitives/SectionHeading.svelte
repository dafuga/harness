<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Login' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-section data-harness-component="section-heading" class="section-heading">
	<hx-h2 class="section-heading-text">{label}</hx-h2>
</hx-section>

<style>
	.section-heading {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
		background: transparent;
		border: 0;
		border-radius: 0;
	}

	.section-heading-text {
		box-sizing: border-box;
		display: block;
		margin: 0;
		padding: 0;
		font-size: 12px;
		font-weight: 700;
		line-height: 16px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
</style>
