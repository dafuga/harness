<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Get a new code' };
	export const examples = {
		PrivateBrowserViewerPage: {
			label: 'Take over',
			appearance: 'solid-primary' as const,
			onclick: () => undefined
		}
	};
</script>

<script lang="ts">
	let {
		label,
		type = 'button',
		disabled = false,
		busy = false,
		appearance = 'default',
		onclick
	}: {
		label: string;
		type?: 'button' | 'submit' | 'reset';
		disabled?: boolean;
		busy?: boolean;
		appearance?: 'default' | 'neutral' | 'soft-primary' | 'primary' | 'solid-primary';
		onclick?: (event: MouseEvent) => void;
	} = $props();

	const variantClass = $derived(
		appearance === 'default' ? 'text-button' : `text-button text-button-${appearance}`
	);
</script>

<hx-button
	{type}
	class={variantClass}
	disabled={disabled || busy}
	aria-busy={busy ? 'true' : undefined}
	{onclick}
	data-harness-component="text-button">{label}</hx-button
>

<style>
	.text-button {
		box-sizing: border-box;
		width: var(--hx-text-button-width, auto);
		min-width: 146px;
		height: var(--hx-text-button-height, 40px);
		margin: 0;
		padding: var(--hx-space-12) var(--hx-space-20);
		border: 1px solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-text-button-font-size, 14px);
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.text-button:is(.text-button-neutral, .text-button-soft-primary, .text-button-primary) {
		min-width: 0;
		padding: 0 16px;
	}

	.text-button-neutral {
		border-color: var(--hx-color-border-strong);
		background: var(--hx-color-surface-card);
	}

	.text-button-soft-primary {
		border-color: var(--hx-color-primary-line);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}

	.text-button-primary {
		border-color: var(--hx-color-primary-fill);
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-on-accent);
	}

	:global(html[data-theme='light']) .text-button-primary {
		color: var(--hx-color-primary-ink);
	}

	.text-button:is(.text-button-neutral, .text-button-soft-primary, .text-button-primary):disabled {
		cursor: not-allowed;
		opacity: 0.4;
	}

	/* solid-primary: base-primary fill with contrast text, 96x34 with no border (the Take over action). */
	.text-button.text-button-solid-primary {
		width: 96px;
		min-width: 0;
		height: 34px;
		padding: 0 var(--hx-space-16);
		border: 0;
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		line-height: normal;
		letter-spacing: normal;
	}

	.text-button.text-button-solid-primary:disabled {
		cursor: not-allowed;
		opacity: 0.4;
	}
</style>
