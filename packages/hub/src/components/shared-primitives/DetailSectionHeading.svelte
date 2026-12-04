<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Import' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-div data-harness-component="detail-section-heading">
	<hx-h2 class="detail-section-heading">{label}</hx-h2>
</hx-div>

<style>
	.detail-section-heading {
		margin: 0;
		padding: 0;
		font-size: 12px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: 0.02em;
		text-transform: uppercase;
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
</style>
