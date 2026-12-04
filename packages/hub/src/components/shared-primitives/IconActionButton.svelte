<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	/** Example props that reproduce the design crop: a check icon and an accessible name. */
	export const example = { label: 'Mark done' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="icon-action-button" type="button" aria-label={label}>
	<hx-svg class="icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></hx-svg
	>
</hx-button>

<style>
	.icon-action-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 28px;
		height: 28px;
		padding: 0;
		margin: 0;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.icon {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
