<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fhxwvf7a7o -->
<script module lang="ts">
	export const example = { label: 'Open viewer' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="labeled-icon-button" type="button" data-harness-component="labeled-icon-button">
	<hx-svg
		class="labeled-icon-button__icon"
		viewBox="0 0 16 16"
		width="16"
		height="16"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"></hx-svg-path>
		<hx-svg-circle cx="8" cy="8" r="2"></hx-svg-circle>
	</hx-svg>
	<hx-span class="labeled-icon-button__label">{label}</hx-span>
</hx-button>

<style>
	.labeled-icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		width: 131px;
		height: 34px;
		min-width: 0;
		margin: 0;
		padding: 0 14px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.labeled-icon-button__icon {
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: var(--hx-color-text);
		stroke-width: 1.5;
	}

	.labeled-icon-button__label {
		white-space: nowrap;
	}
</style>
