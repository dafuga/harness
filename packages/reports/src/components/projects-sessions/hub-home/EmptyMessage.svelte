<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		kind = 'empty',
		title,
		text,
		bars = false,
		retry
	}: {
		kind?: 'empty' | 'loading' | 'error' | 'failed' | 'offline';
		title?: string;
		text: string;
		/** Grey placeholder bars instead of words while loading. */
		bars?: boolean;
		retry?: () => void;
	} = $props();
</script>

<hx-div
	data-part="EmptyMessage"
	data-harness-component="empty-message"
	data-kind={kind}
	role={kind === 'error' || kind === 'failed' ? 'alert' : 'status'}
>
	{#if bars}<hx-span class="em-bar" aria-hidden="true"></hx-span><hx-span class="em-bar" aria-hidden="true"></hx-span
		><hx-span class="em-bar" aria-hidden="true"></hx-span><hx-span class="em-read">{text}</hx-span>
	{:else}
		{#if title}<hx-h3 class="em-title">{title}</hx-h3>{/if}
		{#if text}<hx-p class="em-text">{text}</hx-p>{/if}
	{/if}
	{#if retry}<hx-button type="button" onclick={retry}>Try again</hx-button>{/if}
</hx-div>

<style>
	div {
		display: grid;
		justify-items: center;
		gap: var(--hx-space-2);
		padding: var(--hx-space-26) var(--hx-space-16);
		border: var(--hx-border-thin) dashed var(--oh-line, var(--hx-color-border));
		border-radius: var(--hx-radius-sheet);
		color: var(--oh-muted, var(--hx-color-text-muted));
		font-size: var(--hx-type-size-sm);
		text-align: center;
		overflow-wrap: anywhere;
	}
	div[data-kind='error'],
	div[data-kind='failed'] {
		border-style: solid;
		background: var(--oh-card, var(--hx-color-surface-raised));
		color: var(--hx-color-error);
		padding: var(--hx-space-20) var(--hx-space-16);
	}
	div[data-kind='loading'],
	div[data-kind='offline'] {
		color: var(--hx-color-text-muted);
	}
	div[data-kind='loading']:has(.em-bar) {
		justify-items: start;
		gap: 0;
		padding: 0;
		border: 0;
	}
	.em-bar {
		width: 90%;
		height: var(--hx-space-14);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-border-strong);
	}
	.em-bar:first-child {
		width: 45%;
		height: var(--hx-space-18);
	}
	.em-bar:nth-child(3) {
		width: 75%;
	}
	.em-read {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.em-title {
		margin: 0;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text);
	}
	.em-text {
		margin: 0;
		color: inherit;
		font-size: var(--hx-type-size-sm);
	}
	button {
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		min-height: 40px;
		padding: 0 var(--hx-space-18);
		margin-top: var(--hx-space-4);
		border: 0;
		border-radius: var(--hx-radius-pill);
		cursor: pointer;
	}
	button:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
</style>
