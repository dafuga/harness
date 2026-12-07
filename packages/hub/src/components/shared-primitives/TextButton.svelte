<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Get a new code' };

	export const examples = {
		VaultRequestReviewDialog: {
			appearance: 'danger' as const,
			get children() {
				return denyContent;
			}
		}
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label,
		type = 'button',
		disabled = false,
		busy = false,
		appearance = 'default',
		onclick,
		children
	}: {
		type?: 'button' | 'submit' | 'reset';
		disabled?: boolean;
		busy?: boolean;
		onclick?: (event: MouseEvent) => void;
		children?: Snippet;
	} & (
		| { label: string; appearance?: 'default' | 'neutral' | 'soft-primary' | 'primary' }
		| { label?: never; appearance: 'danger' }
	) = $props();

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
	data-harness-component="text-button"
	>{#if !children}{label}{/if}{@render children?.()}</hx-button
>

{#snippet denyContent()}Deny{/snippet}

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

	.text-button-danger {
		width: var(--hx-text-button-width, 77px);
		min-width: 0;
		height: var(--hx-text-button-height, 44px);
		padding: 0 var(--hx-space-20);
		border-color: var(--hx-color-error-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-error-ink);
		font-size: var(--hx-text-button-font-size, 14px);
		font-weight: 700;
		line-height: normal;
		letter-spacing: normal;
	}

	.text-button:is(
			.text-button-neutral,
			.text-button-soft-primary,
			.text-button-primary,
			.text-button-danger
		):disabled {
		cursor: not-allowed;
		opacity: 0.4;
	}
</style>
