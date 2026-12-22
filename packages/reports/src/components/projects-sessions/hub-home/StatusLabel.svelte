<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import type { Snippet } from 'svelte';

	let {
		state,
		status,
		label,
		tone: toneOverride,
		icon,
		title,
		ariaLabel,
		onOpen,
		count,
		children
	}: {
		state?: string;
		status?: string;
		label?: string;
		/** Sets the colour when the status word does not decide it. */
		tone?: 'warn' | 'info' | 'ok' | 'error' | 'neutral' | 'accent';
		/** SVG path drawn before the word. */
		icon?: string;
		title?: string;
		ariaLabel?: string;
		/** Makes the label a button. */
		onOpen?: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
		/** Open comments: draws the comment label, or nothing at zero. */
		count?: number;
		/** Replaces the word, for a commit or a count beside it. */
		children?: Snippet;
	} = $props();
	const key = $derived((state?.trim() || status?.trim() || '').toLowerCase());
	const tone = $derived.by(() => {
		if (toneOverride) return toneOverride;
		if (count !== undefined) return 'accent';
		if (
			[
				'needs-input',
				'needs you',
				'needs-you',
				'waiting',
				'paused',
				'blocked',
				'in review',
				'in-review'
			].includes(key)
		)
			return 'warn';
		if (['running', 'working', 'scheduled', 'in-progress', 'in_progress', 'active'].includes(key))
			return 'info';
		if (['done', 'ready', 'approved', 'complete', 'verified'].includes(key)) return 'ok';
		if (['failed', 'error'].includes(key)) return 'error';
		return 'neutral';
	});
</script>

{#snippet pill()}
	{@const path = icon ?? (count === undefined ? undefined : 'M4 4h16v13H9l-5 4z')}
	<Pill variant="compact" {tone} state={key}
		>{#if path}<hx-svg
				viewBox="0 0 24 24"
				width="14"
				height="14"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				aria-hidden="true"><hx-svg-path d={path} /></hx-svg
			>{/if}{#if children}{@render children()}{:else}{count ??
				(label?.trim() || status?.trim() || state?.trim() || 'Unavailable')}{/if}</Pill
	>
{/snippet}

{#if count === undefined || count > 0}
	<hx-span
		class="status-label"
		data-part="StatusLabel"
		data-field="status"
		data-harness-component="status-label"
		data-status={key}
		data-tone={tone}
		{title}
		>{#if onOpen}<hx-button
				type="button"
				class="status-open"
				aria-label={ariaLabel ?? (count === undefined ? undefined : count + ' open comments')}
				onclick={onOpen}>{@render pill()}</hx-button
			>{:else}{@render pill()}{/if}</hx-span
	>
{/if}

<style>
	.status-label {
		display: inline-flex;
	}
	.status-open {
		display: inline-flex;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.status-label :global(.pill) {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		padding: var(--hx-space-2) var(--hx-space-9);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-hub-raised);
		color: inherit;
		font-size: var(--hx-type-size-xs);
		line-height: var(--hx-style-leading-normal);
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
	}
	[data-tone='warn'] {
		color: var(--hx-color-warning);
	}
	[data-tone='info'] {
		color: var(--hx-color-info);
	}
	[data-tone='ok'] {
		color: var(--hx-color-success);
	}
	[data-tone='error'] {
		color: var(--hx-color-error-ink);
	}
	[data-tone='accent'] {
		color: var(--hx-color-hub-accent);
	}
	.status-label:not([data-tone='neutral']) :global(.pill) {
		background: color-mix(in srgb, currentColor 14%, transparent);
	}
</style>
