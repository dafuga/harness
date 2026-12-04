<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_s4w3nhqgwb -->
<script module lang="ts">
	export const example = { label: 'Close' };
</script>

<script lang="ts">
	let {
		label,
		variant = 'outlined',
		onclick
	}: { label: string; variant?: 'outlined' | 'plain'; onclick?: () => void } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (The atom renders a native button.) -->
<hx-button
	type="button"
	class="close-icon-button"
	aria-label={label}
	data-variant={variant}
	{onclick}
	data-harness-component="close-icon-button"
>
	<hx-svg
		viewBox={variant === 'plain' ? '0 0 24 24' : '0 0 14 14'}
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path
			d={variant === 'plain' ? 'M6 6l12 12M18 6L6 18' : 'M3 3l8 8M11 3l-8 8'}
			fill="none"
			stroke="currentColor"
			stroke-width={variant === 'plain' ? '2' : '1.6'}
			stroke-linecap="round"
		></hx-svg-path>
	</hx-svg>
</hx-button>

<style>
	.close-icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		min-width: 0;
		height: 34px;
		min-height: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		cursor: pointer;
	}
	.close-icon-button[data-variant='plain'] {
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		border-color: transparent;
		background: transparent;
	}
	.close-icon-button :global(svg) {
		width: var(--hx-space-14);
		height: var(--hx-space-14);
	}
	.close-icon-button[data-variant='plain'] :global(svg) {
		width: var(--hx-space-18);
		height: var(--hx-space-18);
	}
	@media (max-width: 600px) {
		.close-icon-button,
		.close-icon-button[data-variant='plain'] {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
		}
		.close-icon-button {
			background: var(--hx-color-surface);
			border-color: var(--hx-color-border);
			border-radius: var(--hx-radius-large);
			color: var(--hx-color-text);
		}
		.close-icon-button[data-variant='plain'] {
			color: var(--hx-color-text-supporting);
		}
		.close-icon-button :global(svg) {
			width: var(--hx-space-18);
			height: var(--hx-space-18);
		}
		.close-icon-button[data-variant='plain'] :global(svg) {
			width: var(--hx-space-22);
			height: var(--hx-space-22);
		}
	}
</style>
