<!-- @harness-uid u_yeo4yxxdat -->
<script lang="ts" module>
	export const example = { text: 'Sat 5 Dec' };
</script>

<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="due-date-label" data-harness-component="due-date-label">
	<hx-span class="due-date-label__pill">{text}</hx-span>
	<hx-svg class="due-date-label__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"
		><hx-svg-path d="M9 6l6 6-6 6" /></hx-svg
	>
</hx-span>

<style>
	.due-date-label {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		color: var(--hx-color-text-supporting);
	}

	/* The design's 66px pill is drawn with the generic sans-serif face. The Inter-first
	   body stack falls back to a wider face on hosts without Inter, which made it 75px. */
	.due-date-label__pill {
		display: inline-block;
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-supporting);
		font-family: sans-serif;
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1.4;
		white-space: nowrap;
	}

	.due-date-label__icon {
		width: var(--hx-space-18);
		height: var(--hx-space-18);
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
