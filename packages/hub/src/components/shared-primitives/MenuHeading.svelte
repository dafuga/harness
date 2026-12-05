<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { title: 'Menu' };
</script>

<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<hx-section data-harness-component="menu-heading">
	<hx-h2 class="menu-heading">{title}</hx-h2>
</hx-section>

<style>
	.menu-heading {
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		color: var(--hx-color-text-dialog);
		font-size: 18px;
		font-weight: 700;
		line-height: 24px;
		white-space: nowrap;
	}
</style>
