<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- prettier-ignore -->
<script module lang="ts">
	export const example = { label: 'Back' };
	export const examples = {
		HubWorkDialog: { label: '×', variant: 'close' as const }
	};
</script>

<script lang="ts">
	let { label, variant = 'default' }: { label: string; variant?: 'default' | 'close' } = $props();

	const buttonClass = $derived(
		variant === 'close' ? 'icon-button icon-button-close' : 'icon-button'
	);
</script>

<hx-button
	data-harness-component="icon-button"
	class={buttonClass}
	type="button"
	aria-label={label}
>
	{#if variant === 'close'}
		<hx-svg class="icon-button-close-icon" viewBox="0 0 14 14" aria-hidden="true">
			<hx-svg-path d="M2 2l10 10M12 2L2 12"></hx-svg-path>
		</hx-svg>
	{:else}
		<hx-svg class="icon-button-icon" viewBox="0 0 24 24" aria-hidden="true">
			<hx-svg-path d="M19 12H5M11 6l-6 6 6 6"></hx-svg-path>
		</hx-svg>
	{/if}
</hx-button>

<style>
	.icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text-dialog);
		cursor: pointer;
	}

	.icon-button-icon {
		display: block;
		flex: none;
		width: 16px;
		height: 16px;
		color: var(--hx-color-text-dialog);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.icon-button.icon-button-close {
		width: 32px;
		height: 32px;
		border-radius: var(--hx-radius-small);
	}

	.icon-button-close-icon {
		display: block;
		flex: none;
		width: 14px;
		height: 14px;
		color: var(--hx-color-text-dialog);
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}
</style>
