<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_aercsr6zy6 -->
<script module lang="ts">
	export const example = { text: 'TODAY' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-h3 class="day-heading" data-harness-component="day-heading">{text}</hx-h3>

<style>
	.day-heading {
		margin: 0;
		padding: var(--hx-space-8) var(--hx-space-4);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-label);
		letter-spacing: var(--hx-style-tracking-label);
		text-transform: uppercase;
		white-space: nowrap;
	}
</style>
